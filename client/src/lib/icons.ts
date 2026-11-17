/**
 * Centralized Icon Registry
 *
 * All icons used across ContextCraft are imported once here and exported
 * under semantic/logical names. Pages and components should import from
 * this file rather than importing directly from "lucide-react".
 *
 * To swap the icon library in future, update only this file.
 */
export {
  // ── Navigation & Layout ─────────────────────────────────────────────────
  LayoutDashboard as IconDashboard,
  Settings as IconSettings,
  Menu as IconMenu,
  ChevronLeft as IconChevronLeft,
  ChevronRight as IconChevronRight,
  ChevronDown as IconChevronDown,
  ChevronUp as IconChevronUp,
  PanelLeft as IconSidebar,
  Home as IconHome,
  Map as IconSitemap,

  // ── Pipeline & Workflow ──────────────────────────────────────────────────
  GitBranch as IconPipeline,
  Workflow as IconWorkflow,
  Waypoints as IconWaypoints,
  Server as IconServer,
  Play as IconRun,
  Square as IconStop,
  RefreshCw as IconRefresh,
  Loader2 as IconLoading,
  Activity as IconActivity,
  Cpu as IconProcess,
  Layers as IconStages,
  Zap as IconAgent,

  // ── Document & File ──────────────────────────────────────────────────────
  FileText as IconDocument,
  File as IconFile,
  FolderOpen as IconFolder,
  Upload as IconUpload,
  Download as IconDownload,
  FilePlus as IconFileAdd,
  FileSearch as IconFileSearch,
  FileJson as IconFileJson,
  FileOutput as IconFileExport,

  // ── Import Connectors ────────────────────────────────────────────────────
  Cloud as IconCloud,
  Database as IconDatabase,
  HardDrive as IconStorage,
  Link as IconConnector,
  Link2 as IconLink2,

  // ── Parser / Processing ──────────────────────────────────────────────────
  ScanText as IconParse,
  Scissors as IconChunk,
  Brain as IconBrain,
  Type as IconText,
  Braces as IconEmbed,
  Binary as IconVector,

  // ── API & Search ─────────────────────────────────────────────────────────
  Search as IconSearch,
  Globe as IconApi,
  Code as IconCode,
  Terminal as IconTerminal,
  Webhook as IconWebhook,
  TestTube as IconTest,
  BarChart2 as IconMetrics,

  // ── CRUD Actions ─────────────────────────────────────────────────────────
  Plus as IconAdd,
  Pencil as IconEdit,
  Trash2 as IconDelete,
  Save as IconSave,
  Copy as IconCopy,
  Eye as IconView,
  EyeOff as IconHide,
  Check as IconCheck,
  X as IconClose,
  RotateCcw as IconReset,

  // ── Validation & Status ──────────────────────────────────────────────────
  CheckCircle as IconSuccess,
  Circle as IconCircle,
  ArrowUpDown as IconSortNeutral,
  XCircle as IconError,
  AlertTriangle as IconWarning,
  Info as IconInfo,
  AlertCircle as IconAlert,
  CircleDot as IconActive,
  CircleOff as IconInactive,
  Eye as IconEye,
  EyeOff as IconEyeOff,

  // ── Evaluation ───────────────────────────────────────────────────────────
  FlaskConical as IconEvaluation,
  BarChart3 as IconChart,
  LineChart as IconLineChart,
  PieChart as IconPieChart,
  TrendingUp as IconTrend,
  Target as IconTarget,
  ArrowUpCircle as IconArrowUpCircle,
  Clock as IconClock,
  ClipboardList as IconReport,

  // ── User & Security ──────────────────────────────────────────────────────
  User as IconUser,
  Users as IconUsers,
  LogOut as IconLogout,
  LogIn as IconLogin,
  Lock as IconLock,
  Key as IconKey,
  ShieldCheck as IconSecurity,
  Shield as IconShield,

  // ── Misc ─────────────────────────────────────────────────────────────────
  Star as IconStar,
  Heart as IconFavorite,
  Tag as IconTag,
  Filter as IconFilter,
  SlidersHorizontal as IconSliders,
  Settings2 as IconColumnSettings,
  GripVertical as IconGrip,
  ArrowUp as IconArrowUp,
  ArrowDown as IconArrowDown,
  ChevronsLeft as IconPageFirst,
  ChevronsRight as IconPageLast,
  SortAsc as IconSortAsc,
  SortDesc as IconSortDesc,
  MoreVertical as IconMoreVertical,
  MoreHorizontal as IconMoreHorizontal,
  ExternalLink as IconExternalLink,
  HelpCircle as IconHelp,
  Bot as IconBot,
  Sparkles as IconAI,
  MessageSquare as IconChat,
  Bell as IconNotification,
  Sun as IconLightTheme,
  Moon as IconDarkTheme,
  Palette as IconTheme,
  LayoutGrid as IconLayoutGrid,
  List as IconList,
  Send as IconSend,
  ArrowLeft as IconArrowLeft,
  Network as IconNetwork,
  Wallet as IconCosting,
} from "lucide-react";

// ── Type export for icon components ─────────────────────────────────────────
export type { LucideIcon } from "lucide-react";
