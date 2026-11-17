import { useEffect, useMemo, useState } from 'react';
import { Loader2, RotateCcw, TestTube } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  useClassificationCatalog,
  useClassificationProfiles,
  useClassificationTask,
  type ClassificationTaskInput,
} from '@/hooks/useClassification';
import type { ClassificationConfig } from '../lib/types';
import { parseConfigJson, validateConfig } from '../lib/validation';
import { ResultCard } from './ResultCard';

const EDITOR = '__editor__';
const PASTE = '__paste__';

interface SampleTestProps {
  /** Pre-select a saved profile (row "Evaluate" action, CLF-11). */
  presetProfile?: string;
  /** Unsaved config handed over from the wizard (CLF-67). */
  editorConfig?: ClassificationConfig;
  /** Changes whenever a new preset arrives, so it is applied again. */
  presetNonce: number;
}

/**
 * Runtime test on an inline sample (CLF-70 … CLF-84). Text only: the backend
 * removed the Document route (runtime-classify-file) on 2026-10-07.
 */
export function SampleTest({ presetProfile, editorConfig, presetNonce }: SampleTestProps) {
  const catalog = useClassificationCatalog();
  const { data: profiles = [], isLoading: profilesLoading } = useClassificationProfiles();
  const task = useClassificationTask();

  const [selection, setSelection] = useState('');
  const [configText, setConfigText] = useState('');
  const [sampleText, setSampleText] = useState('');
  const [filename, setFilename] = useState('');
  const [sourcePath, setSourcePath] = useState('');

  useEffect(() => {
    if (editorConfig) setSelection(EDITOR);
    else if (presetProfile) setSelection(presetProfile);
  }, [presetNonce, editorConfig, presetProfile]);

  // CLF-72: pasted configs pass the same checks as a wizard save.
  const pasted = useMemo(
    () => (selection === PASTE && configText.trim() ? parseConfigJson(configText, catalog.data) : null),
    [selection, configText, catalog.data],
  );
  const editorErrors = useMemo(
    () => (selection === EDITOR && editorConfig ? validateConfig(editorConfig, catalog.data) : []),
    [selection, editorConfig, catalog.data],
  );

  const config: ClassificationConfig | undefined =
    selection === EDITOR ? editorConfig : selection === PASTE ? pasted?.config : undefined;
  const profileReady =
    selection === EDITOR ? Boolean(editorConfig) && editorErrors.length === 0 : selection === PASTE ? Boolean(pasted?.config) : Boolean(selection);
  const inputReady = Boolean(sampleText.trim() || filename.trim() || sourcePath.trim());
  const canRun = profileReady && inputReady && !task.isRunning; // CLF-76

  const run = () => {
    if (!canRun) return;
    task.reset();
    // CLF-71: exactly one selector is sent.
    const selector = config ? { config } : { profileName: selection };
    const input: ClassificationTaskInput = { kind: 'text', sampleText, filename, sourcePath, ...selector };
    task.run(input);
  };

  // CLF-83: "Run again" keeps the inputs, "Clear" empties them.
  const clear = () => {
    task.reset();
    setSampleText('');
    setFilename('');
    setSourcePath('');
  };

  const hasOutcome = Boolean(task.result || task.isFailed || task.timedOut || task.dispatchError);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Sample input</CardTitle>
          <CardDescription>
            Runs one profile on the <code>runtime_classification</code> queue — same engine as production, no pipeline
            run. The LLM strategy makes <strong>real, billed</strong> calls, recorded as <code>runtime_test</code>. A
            profile with a guardrail screens the sample before the model sees it, so a masked value reaches the model
            masked. Pasted text counts as page 1.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="clf-eval-config" className="text-sm font-medium">
              Configuration
            </Label>
            <Select value={selection} onValueChange={setSelection}>
              <SelectTrigger id="clf-eval-config" className="h-9 text-sm">
                <SelectValue placeholder={profilesLoading ? 'Loading profiles…' : 'Select a saved profile'} />
              </SelectTrigger>
              <SelectContent>
                {editorConfig && (
                  <SelectItem value={EDITOR} className="text-sm">
                    Unsaved config from the editor
                  </SelectItem>
                )}
                <SelectItem value={PASTE} className="text-sm">
                  Paste a config JSON…
                </SelectItem>
                {selection && selection !== EDITOR && selection !== PASTE && !profiles.some((p) => p.name === selection) && (
                  <SelectItem value={selection} className="text-sm">
                    {selection}
                  </SelectItem>
                )}
                {profiles.map((p) => (
                  <SelectItem key={p.id ?? p.name} value={p.name} className="text-sm">
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {editorErrors.length > 0 && (
              <ul className="space-y-0.5 text-xs text-destructive">
                {editorErrors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>

          {selection === PASTE && (
            <div className="space-y-1.5">
              <Label htmlFor="clf-eval-json" className="text-sm font-medium">
                <code>classification_config</code> JSON
              </Label>
              <Textarea
                id="clf-eval-json"
                rows={7}
                value={configText}
                placeholder='{"dimensions": ["document_type"], "strategies": {…}, "taxonomy": {…}}'
                onChange={(e) => setConfigText(e.target.value)}
                className="font-mono text-xs"
                aria-invalid={Boolean(pasted?.errors.length) || undefined}
              />
              {pasted && pasted.errors.length > 0 && (
                <ul className="space-y-0.5 text-xs text-destructive">
                  {pasted.errors.slice(0, 8).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              {pasted?.config && <p className="text-xs text-emerald-700 dark:text-emerald-400">Config is valid.</p>}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="clf-eval-text" className="text-sm font-medium">
              Sample text
            </Label>
            <Textarea
              id="clf-eval-text"
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              placeholder={'INVOICE\nInvoice Number: INV-2291\nTotal Due: $4,536 …'}
              className="min-h-[180px] text-sm"
              aria-describedby="clf-eval-text-hint"
            />
            {/* CLF-75 */}
            <p id="clf-eval-text-hint" className="text-xs text-muted-foreground">
              Text as a parser would extract it — for keyword and LLM strategies. A filename or source path alone is
              enough for metadata rules.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="clf-eval-filename" className="text-sm font-medium">
                Filename <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="clf-eval-filename"
                value={filename}
                placeholder="e.g. inv_2291.pdf"
                onChange={(e) => setFilename(e.target.value)}
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="clf-eval-source-path" className="text-sm font-medium">
                Source path <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="clf-eval-source-path"
                value={sourcePath}
                placeholder={'e.g. \\\\share\\legal\\contracts\\msa.pdf'}
                onChange={(e) => setSourcePath(e.target.value)}
                className="h-9"
                aria-describedby="clf-eval-source-path-hint"
              />
            </div>
            <p id="clf-eval-source-path-hint" className="text-xs text-muted-foreground md:col-span-2">
              Source path is the full path the document is ingested from. Rules on Source path match any part of it.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={run} disabled={!canRun}>
              {task.isRunning ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Running…
                </>
              ) : (
                <>
                  <TestTube className="mr-2 h-4 w-4" /> {hasOutcome ? 'Run again' : 'Run classification'}
                </>
              )}
            </Button>
            {(task.taskId || sampleText || filename || sourcePath) && (
              <Button variant="ghost" size="sm" onClick={clear} disabled={task.isRunning}>
                <RotateCcw className="mr-2 h-3.5 w-3.5" /> Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <ResultCard
        task={task}
        queue="runtime_classification"
        costNote="recorded as runtime_test"
        emptyHint="Pick a configuration, enter a sample, and run the classification."
      />
    </div>
  );
}
