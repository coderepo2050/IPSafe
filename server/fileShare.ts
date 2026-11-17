/**
 * Safe file serving from the configured network shares.
 *
 * Document metadata stores source paths such as
 * "\\AVDGENAIL18-3\SampleInput\johnson\ClaimsManagement\CLM6008\file.pdf", while the
 * share is only reachable through FILE_SHARE_PATH (e.g. "\\10.73.88.101\SampleInput").
 * Paths are therefore re-rooted under the configured share; the host in a stored or
 * requested path is never used, and no path may leave its share root.
 *
 * Spec: FixSummary/requirements/SAST_REMEDIATION_REQUIREMENTS.md (M2, M3, M4).
 */
import fs from "fs";
import path from "path";
import type { Response } from "express";
import { FILE_SHARE_PATH } from "./config";

export const FILE_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".tiff": "image/tiff",
  ".tif": "image/tiff",
  ".bmp": "image/bmp",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".csv": "text/csv",
  ".html": "text/html",
  ".xml": "application/xml",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Host of FILE_SHARE_PATH, e.g. "10.73.88.101". */
const SHARE_HOST = FILE_SHARE_PATH.replace(/^[\\/]{2}/, "").split(/[\\/]/).filter(Boolean)[0] ?? "";

/** Share roots files may come from, keyed by the root folder name found in stored paths. */
const SHARE_ROOTS: Record<string, string> = {
  sampleinput: FILE_SHARE_PATH,
  databackbone:
    process.env.DATABACKBONE_SHARE_PATH || (SHARE_HOST ? `\\\\${SHARE_HOST}\\DataBackBone` : ""),
};

/** Splits a path in either slash style into its non-empty segments. */
export function pathSegments(p: string): string[] {
  return p.split(/[\\/]+/).filter(Boolean);
}

/** `root` joined with `segments`, or null when the result would leave `root`. */
export function resolveInside(root: string, ...segments: string[]): string | null {
  if (!root) return null;
  const base = path.resolve(root);
  const target = path.resolve(base, ...segments);
  const rel = path.relative(base, target);
  if (!rel || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
  return target;
}

/**
 * Re-roots a stored source path under its configured share: everything after a
 * known root folder (SampleInput, DataBackBone) is resolved inside that share.
 * Returns the segments after the root folder plus the share root, or null.
 */
export function splitAtShareRoot(sourcePath: string): { root: string; segments: string[] } | null {
  const segs = pathSegments(sourcePath);
  for (let i = 0; i < segs.length - 1; i++) {
    const root = SHARE_ROOTS[segs[i].toLowerCase()];
    if (root) return { root, segments: segs.slice(i + 1) };
  }
  return null;
}

/** Content types a browser would execute script in. */
const ACTIVE_CONTENT = /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|application\/xml|text\/xml)\b/i;

/**
 * Headers for any user-supplied file shown inline: no MIME sniffing, and HTML/SVG/XML
 * rendered in a sandbox so embedded script never runs on the app's origin.
 */
export function guardInlineFile(res: Response, contentType: string | null | undefined): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (contentType && ACTIVE_CONTENT.test(contentType)) {
    res.setHeader("Content-Security-Policy", "sandbox; frame-ancestors 'self'");
  }
}

function inlineDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** Sends a file that has already been resolved inside a share root. Returns its size. */
export function sendShareFile(res: Response, filePath: string): number {
  const contentType = FILE_MIME_MAP[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  guardInlineFile(res, contentType);
  res.setHeader("Content-Disposition", inlineDisposition(path.basename(filePath)));
  const fileBuffer = fs.readFileSync(filePath);
  res.send(fileBuffer);
  return fileBuffer.length;
}

/** First candidate that exists as a regular file, or undefined. */
export function firstExistingFile(candidates: (string | null | undefined)[]): string | undefined {
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Missing or not accessible — try the next one.
    }
  }
  return undefined;
}
