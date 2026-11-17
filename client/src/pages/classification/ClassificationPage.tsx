/**
 * Content Classification profiles.
 *
 * Same structure as the other profile pages (Entity Extraction, Chunking):
 *
 *   Header    — PageHeader (icon, title, subtitle; view toggle + Create on the
 *               right), the same layout as the Search APIs page.
 *   Manage    — the shared data-table list. Opening a row shows the editor
 *               (Back button, heading, then the collapsible sections).
 *   Evaluate  — `Sample`: runtime test on a pasted text. (Document and Pipeline
 *               document modes were removed with their backend routes, 2026-10-07.)
 *
 * Content follows the prototype's Classification hub (V1 subset). Requirements:
 * FixSummary/requirements/classification/CONTENT_CLASSIFICATION_V1_REQUIREMENTS.md
 */

import { useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import { AlertCircle, LayoutGrid, List, Plus, Settings, Tags, TestTube, type LucideIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { useClassificationCatalog } from '@/hooks/useClassification';
import { cn } from '@/lib/utils';
import { Callout } from './components/Callout';
import { SampleTest } from './evaluate/SampleTest';
import { ProfilesManager } from './manage/ProfilesManager';
import { ProfileEditorView } from './ProfileEditorView';
import { useClassificationCapability } from './lib/capability';
import type { ClassificationConfig } from './lib/types';

type Tab = 'manage' | 'test';

/** Tab button — same look as the Search APIs page. */
function TabButton({ active, onClick, icon: Icon, children }: { active: boolean; onClick: () => void; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'flex h-8 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors',
        active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}

export default function ClassificationPage() {
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const capability = useClassificationCapability();
  const catalog = useClassificationCatalog();

  // CLF-03: the tab lives in the URL (`?tab=evaluate`).
  const activeTab: Tab = new URLSearchParams(search).get('tab') === 'evaluate' ? 'test' : 'manage';
  const setActiveTab = (tab: Tab) => setLocation(tab === 'test' ? `${location}?tab=evaluate` : location);

  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');
  const [editor, setEditor] = useState<{ open: boolean; name: string | null }>({ open: false, name: null });

  // Evaluate presets, from a row's "Evaluate" action or the wizard's "Test this profile".
  const runtimeOff = capability?.runtimeEnabled === false;
  const [preset, setPreset] = useState<{ profile?: string; config?: ClassificationConfig; nonce: number }>({ nonce: 0 });

  const catalogUnavailable = Boolean(catalog.error) || (!catalog.isLoading && !catalog.data?.strategies.length);

  const openCreate = () => setEditor({ open: true, name: null });
  const openProfile = (name: string) => setEditor({ open: true, name });
  const closeEditor = () => setEditor({ open: false, name: null });

  const evaluateProfile = (name: string) => {
    setPreset((p) => ({ profile: name, config: undefined, nonce: p.nonce + 1 }));
    setActiveTab('test');
  };
  const evaluateConfig = (config: ClassificationConfig) => {
    setPreset((p) => ({ profile: undefined, config, nonce: p.nonce + 1 }));
    setActiveTab('test');
  };

  // ── Editor view — full page with a Back button, as on every profile page ──
  // Kept MOUNTED (just hidden) while the user tests from it on the Evaluate tab,
  // so unsaved edits survive the round trip. It used to unmount and reload the
  // saved profile, silently dropping the edits.
  const showEditor = activeTab === 'manage' && editor.open;
  const editorView = editor.open ? (
    <div hidden={!showEditor}>
      <ProfileEditorView editName={editor.name} onClose={closeEditor} onTest={evaluateConfig} />
    </div>
  ) : null;

  // ── Landing view ──
  return (
    <>
      {editorView}
      {!showEditor && (
    <div className="min-h-full bg-muted/30">
      {/* Page header — same layout as Search APIs: icon, title, subtitle, actions on the right */}
      <PageHeader
        title="Content Classification"
        subtitle={
          activeTab === 'manage'
            ? 'Manage your content classification profiles and bind them to pipeline classification nodes.'
            : 'Run a profile on a sample text before using it in a pipeline.'
        }
        icon={Tags}
        iconVariant="primary"
        actions={
          activeTab === 'manage' ? (
            <>
              <div className="flex items-center gap-0.5 rounded-lg border bg-card p-0.5 shadow-sm">
                <Button
                  variant={viewMode === 'cards' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('cards')}
                  className="h-7 rounded-md px-2.5"
                  aria-label="Cards view"
                  aria-pressed={viewMode === 'cards'}
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('list')}
                  className="h-7 rounded-md px-2.5"
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
              {/* CLF-15 */}
              <Button size="sm" className="gap-1.5 rounded-lg" onClick={openCreate} disabled={catalogUnavailable}>
                <Plus className="h-4 w-4" />
                Create Profile
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="space-y-6 p-6">
      {/* Manage | Evaluate — same tab strip as Search APIs */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex h-10 items-center gap-1 rounded-xl border bg-card p-1 shadow-sm" role="tablist" aria-label="Content Classification">
          <TabButton active={activeTab === 'manage'} onClick={() => setActiveTab('manage')} icon={Settings}>
            Manage
          </TabButton>
          <TabButton active={activeTab === 'test'} onClick={() => setActiveTab('test')} icon={TestTube}>
            Evaluate
          </TabButton>
        </div>

      </div>

      {activeTab === 'test' && editor.open && (
        <Callout title={editor.name ? `“${editor.name}” is open in the editor` : 'A new profile is open in the editor'}>
          Your unsaved changes are kept.{' '}
          <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setActiveTab('manage')}>
            Back to the editor
          </button>
        </Callout>
      )}

      {capability && !capability.enabled && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            The <code>classification</code> capability is missing or disabled on this platform, so pipelines cannot run a
            classification step.
          </AlertDescription>
        </Alert>
      )}

      {/* CLF-16 */}
      {catalogUnavailable && !catalog.isLoading && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            The classification strategy catalog could not be loaded (<code>GET /classification/strategy-catalog</code>), so
            there are no strategies to offer. Profiles cannot be created or edited until it is reachable.
          </AlertDescription>
        </Alert>
      )}

      {activeTab === 'manage' && (
        <ProfilesManager
          viewMode={viewMode}
          catalogUnavailable={catalogUnavailable}
          onCreate={openCreate}
          onOpen={openProfile}
          onTest={evaluateProfile}
        />
      )}

      {activeTab === 'test' &&
        (runtimeOff ? (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Runtime testing is not enabled for the classification capability on this platform.
            </AlertDescription>
          </Alert>
        ) : (
          <SampleTest presetProfile={preset.profile} editorConfig={preset.config} presetNonce={preset.nonce} />
        ))}
      </div>
    </div>
      )}
    </>
  );
}
