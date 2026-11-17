import { SystemCapability, capabilityKeyOf } from '@/contexts/CapabilitiesContext';
import { Cpu, Cloud } from 'lucide-react';
import {
  configFieldsFromSchema,
  type ParserConfigField,
} from '@/pages/parser-profiles/headless/parserConfigFields';

/**
 * The config-field shape `ParsersPage` renders.
 *
 * Defined once, in the headless module, so the schema-derived fields and the
 * hardcoded fallback below cannot drift apart. It adds `connection_profile` and
 * `model` widget types plus the `when` condition — all of which the backend
 * schema can now express.
 */
export type ConfigField = ParserConfigField;

export interface ParserType {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: any;
  accuracy?: string;
  type: string;
  stats?: {
    accuracy: number;
    speed: number;
    speedLabel: string;
    cost: string;
    tags: string[];
  };
  details?: {
    purpose: string;
    howItWorks: string;
    bestFor: string;
    examples: string;
  };
  configFields: ConfigField[];
}

// Map capability_key to parser id (lowercase, hyphenated format)
const CAPABILITY_KEY_TO_PARSER_ID: Record<string, string> = {
  'Tesseract': 'tesseract',
  'PaddleOCR': 'paddle-ocr',
  'DeepSeek': 'deepseek-ocr',
  'Docling': 'docling',
  'MinerU': 'mineru',
  'AzureDocumentAI': 'azure-document-ai',
  'GoogleDocumentAI': 'google-document-ai',
};

// Map parser types to their configuration fields
const getConfigFieldsForParser = (capability_key: string): ConfigField[] => {
  const configFieldsMap: Record<string, ConfigField[]> = {
    'Tesseract': [
      { name: "language", label: "OCR Language", type: "select", options: ["eng", "spa", "fra", "deu", "ita"], required: true, default: "eng" },
    ],
    'PaddleOCR': [
      { name: "detModel", label: "Detection Model", type: "select", options: ["ch_PP-OCRv3_det", "ch_PP-OCRv2_det", "en_PP-OCRv3_det"], required: true, default: "ch_PP-OCRv3_det" },
      { name: "recModel", label: "Recognition Model", type: "select", options: ["ch_PP-OCRv3_rec", "ch_PP-OCRv2_rec", "en_PP-OCRv3_rec"], required: true, default: "ch_PP-OCRv3_rec" },
      { name: "clsModel", label: "Classification Model", type: "select", options: ["ch_ppocr_mobile_v2.0_cls", "ch_ppocr_mobile_v2.0_cls_slim"], required: false },
      { name: "useAngleCls", label: "Use Angle Classification", type: "switch", default: true },
      { name: "useMp", label: "Use Multiprocessing", type: "switch", default: false },
      { name: "totalProcessNum", label: "Process Number", type: "number", min: 1, max: 8, default: 1 },
    ],
    'DeepSeek': [
      { name: "apiKey", label: "API Key", type: "password", required: false },
      { name: "modelVersion", label: "Model Version", type: "select", options: ["v1", "v2", "latest"], required: true, default: "latest" },
      { name: "language", label: "Language", type: "select", options: ["auto", "en", "zh", "ja", "ko"], required: true, default: "auto" },
      { name: "confidence", label: "Confidence Threshold", type: "slider", min: 0, max: 1, step: 0.1, default: 0.8 },
    ],
    'Docling': [
      { name: "extractionMode", label: "Extraction Mode", type: "select", options: ["fast", "accurate", "hybrid"], required: true, default: "hybrid" },
      { name: "preserveLayout", label: "Preserve Layout", type: "switch", default: true },
      { name: "enableTables", label: "Enable Table Extraction", type: "switch", default: true },
      { name: "enableImages", label: "Enable Image Extraction", type: "switch", default: false },
    ],
    'MinerU': [
      { name: "processingMode", label: "Processing Mode", type: "select", options: ["standard", "deep", "quick"], required: true, default: "standard" },
      { name: "outputFormat", label: "Output Format", type: "select", options: ["text", "markdown", "json"], required: true, default: "text" },
      { name: "enableMetadata", label: "Enable Metadata Extraction", type: "switch", default: true },
      { name: "maxFileSize", label: "Max File Size (MB)", type: "number", min: 1, max: 100, default: 50 },
    ],
    'AzureDocumentAI': [
      { name: "apiKey", label: "API Key", type: "password", required: true },
      { name: "endpoint", label: "Endpoint URL", type: "text", required: true },
      { name: "region", label: "Region", type: "select", options: ["eastus", "westus2", "centralus"], required: true },
      { name: "modelId", label: "Model ID", type: "text", required: false },
      { name: "confidenceThreshold", label: "Confidence Threshold", type: "slider", min: 0, max: 1, step: 0.1, default: 0.8 },
    ],
    'GoogleDocumentAI': [
      { name: "projectId", label: "Project ID", type: "text", required: true },
      { name: "location", label: "Location", type: "select", options: ["us", "eu"], required: true },
      { name: "processorId", label: "Processor ID", type: "text", required: true },
      { name: "credentials", label: "Service Account Key", type: "textarea", required: true },
    ],
  };

  return configFieldsMap[capability_key] || [];
};

// Parse accuracy from description JSON
const parseAccuracy = (description: any): number | undefined => {
  try {
    if (typeof description === 'string') {
      const parsed = JSON.parse(description);
      const accuracy = parsed.Accuracy;
      if (accuracy && typeof accuracy === 'string') {
        const match = accuracy.match(/(\d+)%?/);
        return match ? parseInt(match[1]) : undefined;
      }
    } else if (description && description.Accuracy) {
      const match = description.Accuracy.match(/(\d+)%?/);
      return match ? parseInt(match[1]) : undefined;
    }
  } catch (e) {
    console.warn('Failed to parse accuracy from description:', e);
  }
  return undefined;
};

// Parse speed label from description JSON
const parseSpeedLabel = (description: any): string => {
  try {
    if (typeof description === 'string') {
      const parsed = JSON.parse(description);
      return parsed.Speed || 'Moderate';
    } else if (description && description.Speed) {
      return description.Speed;
    }
  } catch (e) {
    console.warn('Failed to parse speed from description:', e);
  }
  return 'Moderate';
};

// Convert SystemCapability to ParserType
export const mapCapabilityToParserType = (capability: SystemCapability): ParserType | null => {
  try {
    // VERIFIED against the live backend 2026-07-28: `listcapability` serves
    // `queue_name` and NOT `capability_key`. Since 2026-10-08 it serves three
    // parsers (tesseract, docling, awstextract): decomposed parsing
    // (layout_detect, table_specialist, formula_specialist) is switched off on
    // the backend, and nothing here depends on the list. Reading
    // `capability_key` returned undefined for every row, so this lookup failed
    // for ALL parsers and the page received an empty list.
    //
    // The hardcoded map is now only a legacy alias table. When it has no entry we
    // derive the id from the capability itself, which is what makes every real
    // parser variant reachable instead of just the two the map happened to name.
    const capabilityKey = capabilityKeyOf(capability);
    // IMPORTANT: the id must equal the `value` that `/profiles/create-options`
    // returns, because the create form sets `selectedParserType` from that list
    // and the config form looks the parser up by this id. create-options serves
    // the raw queue_name (`layout_detect`), so the id must keep its underscores.
    // An earlier version hyphenated them, which broke the lookup for
    // layout_detect / table_specialist / formula_specialist — 3 of the 6 parsers
    // silently rendered no configuration fields at all.
    const parserId =
      CAPABILITY_KEY_TO_PARSER_ID[capabilityKey] ||
      CAPABILITY_KEY_TO_PARSER_ID[capability.capability_key ?? ''] ||
      capabilityKey.toLowerCase();

    if (!parserId) {
      console.warn('No parser ID could be derived for capability:', capability);
      return null;
    }

    // Parse description JSON
    let descriptionObj: any = {};
    try {
      descriptionObj = typeof capability.description === 'string' 
        ? JSON.parse(capability.description) 
        : capability.description || {};
    } catch (e) {
      console.warn('Failed to parse description JSON:', e);
      descriptionObj = {};
    }

    // Determine category based on Cost or tags
    const isCloudParser = descriptionObj.Cost === 'Paid' || 
                          (Array.isArray(descriptionObj.Tags) && descriptionObj.Tags.includes('Enterprise'));
    const category = isCloudParser ? 'Cloud Parser' : 'Local Parser';
    const icon = isCloudParser ? Cloud : Cpu;

    // Parse accuracy
    const accuracy = parseAccuracy(capability.description);
    const speedLabel = parseSpeedLabel(capability.description);
    
    // Convert speed label to numeric value for sorting (approximate)
    const speedMap: Record<string, number> = {
      'Very Fast': 95,
      'Fast': 80,
      'Moderate': 60,
      'Slow': 40,
    };
    const speed = speedMap[speedLabel] || 60;

    // Get tags from description
    const tags = Array.isArray(descriptionObj.Tags) ? descriptionObj.Tags : [];

    const parserType: ParserType = {
      id: parserId,
      name: capability.display_name,
      description: descriptionObj.Purpose || capability.display_name,
      category,
      icon,
      type: capabilityKey.toLowerCase(),
      stats: {
        accuracy: accuracy || 90,
        speed,
        speedLabel,
        cost: descriptionObj.Cost || 'Free',
        tags,
      },
      details: {
        purpose: descriptionObj.Purpose || '',
        howItWorks: descriptionObj.How_it_works || '',
        bestFor: descriptionObj.Best_for || '',
        examples: descriptionObj.Examples || '',
      },
      // Prefer the REAL field list from the backend's capability schema. The
      // hardcoded map below is a fallback for deployments whose backend has not
      // been re-seeded yet — several of its entries (notably the Docling fields)
      // are fictional and match no worker. Delete the fallback once every parser
      // capability serves a schema. See pages/parser-profiles/headless/.
      configFields:
        configFieldsFromSchema(capability) ??
        getConfigFieldsForParser(capability.capability_key ?? capabilityKey),
    };

    return parserType;
  } catch (error) {
    console.error('Error mapping capability to parser type:', error);
    return null;
  }
};

// Convert array of capabilities to parser types
export const mapCapabilitiesToParserTypes = (capabilities: SystemCapability[]): ParserType[] => {
  return capabilities
    .map(mapCapabilityToParserType)
    .filter((pt): pt is ParserType => pt !== null);
};
