import type {
  Database,
  IssueCategory,
  IssueRow,
  IssueStatus,
  ProfileRow,
  VerificationStatus,
} from './database.types';
import type { FixMyCityClient } from './supabase';

export const ISSUE_IMAGES_BUCKET = 'issue-images';
export const PENDING_IMAGES_BUCKET = 'pending-images';
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface CreateIssueInput {
  title: string;
  description: string;
  category: IssueCategory;
  latitude: number;
  longitude: number;
  address: string;
  landmark?: string;
  /** Required photograph proving the civic issue. Scanned server-side by Gemini. */
  image: File | Blob;
  /** When true, omits reporter_id even if the user is signed in. */
  reportAnonymously?: boolean;
}

export interface SubmitIssueResult {
  issue: IssueRow;
  verificationStatus: 'approved' | 'pending_review';
  reason: string;
  confidence: number;
}

export class SubmitIssueError extends Error {
  code: string;
  suggestedCategory: IssueCategory | null;

  constructor(
    message: string,
    code = 'SUBMIT_FAILED',
    suggestedCategory: IssueCategory | null = null
  ) {
    super(message);
    this.name = 'SubmitIssueError';
    this.code = code;
    this.suggestedCategory = suggestedCategory;
  }
}

export interface ListIssuesFilters {
  status?: IssueStatus;
  category?: IssueCategory;
  verificationStatus?: VerificationStatus | 'all';
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
  search?: string;
  bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  limit?: number;
  offset?: number;
}

export interface SubmitIssueEndpointConfig {
  supabaseUrl: string;
  publishableKey: string;
}

/**
 * Validates the selected image file before sending it to the server-side
 * Gemini verification Edge Function.
 */
export function validateIssueImage(file: File | Blob | null | undefined): void {
  if (!file) {
    throw new SubmitIssueError(
      'A photograph of the civic issue is required to submit a report.',
      'IMAGE_REQUIRED'
    );
  }
  const extension = MIME_TO_EXTENSION[file.type];
  if (!extension) {
    throw new SubmitIssueError(
      'Unsupported image format. Please upload a JPEG, PNG, or WebP image.',
      'INVALID_IMAGE_FORMAT'
    );
  }
  if (file.size <= 0) {
    throw new SubmitIssueError('Selected image file is empty.', 'EMPTY_IMAGE');
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new SubmitIssueError('Image must be 5 MB or smaller.', 'IMAGE_TOO_LARGE');
  }
}

/**
 * Submits a civic issue report + mandatory photograph through the `submit-issue`
 * Supabase Edge Function, which runs Gemini safety, relevance, and category checks.
 */
export async function submitVerifiedIssue(
  client: FixMyCityClient,
  input: CreateIssueInput,
  config: SubmitIssueEndpointConfig
): Promise<SubmitIssueResult> {
  const title = input.title.trim();
  const description = input.description.trim();
  const address = input.address.trim();
  const landmark = input.landmark?.trim() || '';

  if (title.length < 3 || title.length > 120) {
    throw new SubmitIssueError('Title must be between 3 and 120 characters.');
  }
  if (description.length < 5 || description.length > 2000) {
    throw new SubmitIssueError(
      'Description must be between 5 and 2000 characters.'
    );
  }
  if (address.length < 3 || address.length > 300) {
    throw new SubmitIssueError('Address must be between 3 and 300 characters.');
  }
  if (
    !Number.isFinite(input.latitude) ||
    input.latitude < -90 ||
    input.latitude > 90
  ) {
    throw new SubmitIssueError('Latitude must be a number between -90 and 90.');
  }
  if (
    !Number.isFinite(input.longitude) ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    throw new SubmitIssueError(
      'Longitude must be a number between -180 and 180.'
    );
  }

  validateIssueImage(input.image);

  const formData = new FormData();
  formData.append('title', title);
  formData.append('description', description);
  formData.append('category', input.category);
  formData.append('address', address);
  if (landmark) formData.append('landmark', landmark);
  formData.append('latitude', String(input.latitude));
  formData.append('longitude', String(input.longitude));
  formData.append(
    'report_anonymously',
    input.reportAnonymously ? 'true' : 'false'
  );
  const fileName =
    input.image instanceof File
      ? input.image.name
      : `issue.${MIME_TO_EXTENSION[input.image.type] ?? 'jpg'}`;
  formData.append('image', input.image, fileName);

  const { data: sessionData } = await client.auth.getSession();
  const bearerToken = sessionData.session?.access_token ?? config.publishableKey;
  const endpoint = `${config.supabaseUrl.replace(/\/$/, '')}/functions/v1/submit-issue`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: config.publishableKey,
      Authorization: `Bearer ${bearerToken}`,
    },
    body: formData,
  });

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : `Failed to submit issue (HTTP ${response.status}).`;
    const code =
      typeof payload.code === 'string' ? payload.code : 'SUBMIT_FAILED';
    const suggestedCategory =
      typeof payload.suggestedCategory === 'string'
        ? (payload.suggestedCategory as IssueCategory)
        : null;
    throw new SubmitIssueError(message, code, suggestedCategory);
  }

  return {
    issue: payload.issue as IssueRow,
    verificationStatus:
      payload.verificationStatus === 'pending_review'
        ? 'pending_review'
        : 'approved',
    reason: typeof payload.reason === 'string' ? payload.reason : '',
    confidence:
      typeof payload.confidence === 'number' ? payload.confidence : 0,
  };
}

/**
 * Lists civic issues with optional filters and pagination.
 * Defaults to `approved` issues unless explicitly overridden (e.g. for admin review).
 */
export async function listIssues(
  client: FixMyCityClient,
  filters: ListIssuesFilters = {}
): Promise<{ data: IssueRow[]; count: number }> {
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 100);
  const offset = Math.max(filters.offset ?? 0, 0);

  let query = client
    .from('issues')
    .select('*', { count: 'exact' })
    .order(filters.onlyDeleted ? 'deleted_at' : 'created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (filters.onlyDeleted) {
    query = query.not('deleted_at', 'is', null);
  } else if (!filters.includeDeleted) {
    query = query.is('deleted_at', null);
  }

  if (filters.verificationStatus !== 'all' && !filters.onlyDeleted) {
    query = query.eq(
      'verification_status',
      filters.verificationStatus ?? 'approved'
    );
  }

  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  if (filters.category) {
    query = query.eq('category', filters.category);
  }

  if (filters.bounds) {
    const { minLat, maxLat, minLng, maxLng } = filters.bounds;
    query = query
      .gte('latitude', minLat)
      .lte('latitude', maxLat)
      .gte('longitude', minLng)
      .lte('longitude', maxLng);
  }

  if (filters.search) {
    // Strip PostgREST filter delimiters so user input cannot alter the `.or()` clause
    const sanitized = filters.search.replace(/[,()%*\\]/g, '').trim();
    if (sanitized.length > 0) {
      query = query.or(
        `title.ilike.%${sanitized}%,description.ilike.%${sanitized}%,address.ilike.%${sanitized}%`
      );
    }
  }

  const { data, error, count } = await query;

  if (error) {
    throw new Error(`Failed to load issues: ${error.message}`);
  }

  return { data: data ?? [], count: count ?? 0 };
}

/**
 * Fetches a single civic issue by ID. Returns null if not found.
 */
export async function getIssueById(
  client: FixMyCityClient,
  id: string
): Promise<IssueRow | null> {
  const { data, error } = await client
    .from('issues')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load issue: ${error.message}`);
  }

  return data;
}

/**
 * Fetches issues submitted by the currently signed-in user (including pending ones).
 */
export async function getMyIssues(
  client: FixMyCityClient
): Promise<IssueRow[]> {
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) {
    throw new Error('You must be signed in to view your reported issues.');
  }

  const { data, error } = await client
    .from('issues')
    .select('*')
    .eq('reporter_id', authData.user.id)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to load your issues: ${error.message}`);
  }

  return data ?? [];
}

/**
 * Official solver / Master Admin: updates an issue's status (`open` | `in_progress` | `resolved`)
 * and optional status note. When resolving directly, records the official handler metadata.
 */
export async function updateIssueStatus(
  client: FixMyCityClient,
  id: string,
  status: IssueStatus,
  statusNote?: string,
  resolverMeta?: { userId: string; role: string; name: string }
): Promise<IssueRow> {
  const trimmedNote = statusNote?.trim() ?? null;
  const patch: Database['public']['Tables']['issues']['Update'] = {
    status,
    status_note: trimmedNote && trimmedNote.length > 0 ? trimmedNote : null,
  };

  if (status === 'resolved' && resolverMeta) {
    patch.resolved_by = resolverMeta.userId;
    patch.resolved_by_type = resolverMeta.role;
    patch.resolved_by_name = resolverMeta.name;
    patch.resolution_note =
      trimmedNote && trimmedNote.length > 0 ? trimmedNote : null;
  }

  const { data, error } = await client
    .from('issues')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to update issue status: ${error.message}`);
  }

  return data;
}

/**
 * Admin only: creates a temporary signed URL for previewing a quarantined image.
 */
export async function getPendingImageSignedUrl(
  client: FixMyCityClient,
  imagePath: string
): Promise<string | null> {
  const { data, error } = await client.storage
    .from(PENDING_IMAGES_BUCKET)
    .createSignedUrl(imagePath, 3600);

  if (error) {
    return null;
  }
  return data.signedUrl;
}

/**
 * Admin only: approves a quarantined `pending_review` issue by moving its image
 * from the private `pending-images` bucket to the public `issue-images` bucket.
 */
export async function approvePendingIssue(
  client: FixMyCityClient,
  issue: IssueRow
): Promise<IssueRow> {
  const { data: authData } = await client.auth.getUser();
  if (!authData.user) {
    throw new Error('Admin sign-in required.');
  }
  if (!issue.image_path) {
    throw new Error('Pending issue has no image to approve.');
  }

  const { data: blob, error: downloadError } = await client.storage
    .from(PENDING_IMAGES_BUCKET)
    .download(issue.image_path);

  if (downloadError || !blob) {
    throw new Error(
      `Failed to read pending image: ${downloadError?.message ?? 'missing file'}`
    );
  }

  const extension = MIME_TO_EXTENSION[blob.type] ?? 'jpg';
  const publicPath = `issues/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await client.storage
    .from(ISSUE_IMAGES_BUCKET)
    .upload(publicPath, blob, {
      contentType: blob.type || 'image/jpeg',
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Failed to publish approved image: ${uploadError.message}`);
  }

  const { data: publicUrlData } = client.storage
    .from(ISSUE_IMAGES_BUCKET)
    .getPublicUrl(publicPath);

  const { data: updated, error: updateError } = await client
    .from('issues')
    .update({
      verification_status: 'approved',
      image_path: publicPath,
      image_url: publicUrlData.publicUrl,
      reviewed_by: authData.user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', issue.id)
    .select()
    .single();

  if (updateError) {
    await client.storage
      .from(ISSUE_IMAGES_BUCKET)
      .remove([publicPath])
      .catch(() => {});
    throw new Error(`Failed to approve issue: ${updateError.message}`);
  }

  await client.storage
    .from(PENDING_IMAGES_BUCKET)
    .remove([issue.image_path])
    .catch(() => {});

  return updated;
}

/**
 * Official handlers (Master Admin, NGO, Govt Official): soft-deletes an issue
 * into the Recycle Bin so it can be restored anytime.
 */
export async function moveIssueToBin(
  client: FixMyCityClient,
  id: string,
  reason?: string
): Promise<IssueRow> {
  const { data, error } = await client.rpc('move_issue_to_bin', {
    p_issue_id: id,
    p_reason: reason?.trim() || null,
  });

  if (error) {
    throw new Error(`Failed to move issue to Recycle Bin: ${error.message}`);
  }
  return data;
}

/**
 * Official handlers (Master Admin, NGO, Govt Official): restores a soft-deleted
 * issue from the Recycle Bin with all photos intact.
 */
export async function restoreIssueFromBin(
  client: FixMyCityClient,
  id: string
): Promise<IssueRow> {
  const { data, error } = await client.rpc('restore_issue_from_bin', {
    p_issue_id: id,
  });

  if (error) {
    throw new Error(`Failed to restore issue from Recycle Bin: ${error.message}`);
  }
  return data;
}

/**
 * Master Admin only: permanently deletes an issue and removes its uploaded images (original + proof).
 */
export async function deleteIssue(
  client: FixMyCityClient,
  id: string
): Promise<void> {
  const { data, error } = await client
    .from('issues')
    .delete()
    .eq('id', id)
    .select('image_path, resolution_proof_path')
    .single();

  if (error) {
    throw new Error(
      `Failed to delete issue (Master Admin access required): ${error.message}`
    );
  }

  const toRemovePublic: string[] = [];
  const toRemovePending: string[] = [];

  if (data.image_path) {
    if (data.image_path.startsWith('pending/')) {
      toRemovePending.push(data.image_path);
    } else {
      toRemovePublic.push(data.image_path);
    }
  }
  if (data.resolution_proof_path?.startsWith('issues/')) {
    toRemovePublic.push(data.resolution_proof_path);
  }

  if (toRemovePublic.length > 0) {
    await client.storage.from(ISSUE_IMAGES_BUCKET).remove(toRemovePublic);
  }
  if (toRemovePending.length > 0) {
    await client.storage.from(PENDING_IMAGES_BUCKET).remove(toRemovePending);
  }
}

/**
 * Returns the currently signed-in user's profile, or null if anonymous.
 */
export async function getCurrentProfile(
  client: FixMyCityClient
): Promise<ProfileRow | null> {
  const { data: authData } = await client.auth.getUser();
  if (!authData.user) {
    return null;
  }

  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load profile: ${error.message}`);
  }

  return data;
}

/**
 * Checks whether the currently signed-in user is Master Admin.
 */
export async function isCurrentUserAdmin(
  client: FixMyCityClient
): Promise<boolean> {
  const profile = await getCurrentProfile(client);
  return profile?.role === 'master_admin';
}
