export interface AudioObject {
  readonly questionId: string;
  readonly objectKey: string;
  readonly description: string;
}

export const AUDIO_BUCKET: string;
export const MAX_AUDIO_BYTES: number;
export const AUDIO_OBJECTS: readonly AudioObject[];

export interface ParsedArgs {
  sourceDir: string | null;
  overwrite: boolean;
  dryRun: boolean;
  help: boolean;
}

export function parseArgs(argv: readonly string[]): ParsedArgs;

export type AudioValidation = { ok: true } | { ok: false; reason: string };

export function validateAudioFile(fileName: string, sizeBytes: number): AudioValidation;

export interface PlannedUpload extends AudioObject {
  fileName: string;
}

export interface UploadPlan {
  uploads: PlannedUpload[];
  missing: AudioObject[];
}

export function planUploads(availableFileNames: readonly string[]): UploadPlan;
