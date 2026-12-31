import type {
  AccuracyTag,
  AdminUserEntry,
  IssueRow,
  IssueSolutionRow,
  LeaderboardEntry,
  ProfileRow,
  UserRole,
} from './database.types';
import {
  ISSUE_IMAGES_BUCKET,
  MAX_IMAGE_SIZE_BYTES,
  SubmitIssueError,
  type SubmitIssueEndpointConfig,
} from './issues';
import type { FixMyCityClient } from './supabase';

export const SOLUTION_IMAGES_BUCKET = 'solution-images';
export const AVATARS_BUCKET = 'avatars';
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface UpdateProfileInput {
  full_name?: string | null;
  phone?: string | null;
  organization?: string | null;
  city?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  show_on_leaderboard?: boolean;
}

export async function updateMyProfile(
  client: FixMyCityClient,
  userId: string,
  input: UpdateProfileInput
): Promise<ProfileRow> {
  const { data, error } = await client
    .from('profiles')
    .update({
      full_name: input.full_name?.trim() || null,
      phone: input.phone?.trim() || null,
      organization: input.organization?.trim() || null,
      city: input.city?.trim() || null,
      bio: input.bio?.trim() || null,
      avatar_url: input.avatar_url ?? undefined,
      show_on_leaderboard: input.show_on_leaderboard,
    })
    .eq('id', userId)
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save profile: ${error.message}`);
  }
  return data;
}

export async function uploadMyAvatar(
  client: FixMyCityClient,
  userId: string,
  file: File
): Promise<string> {
  const ext = MIME_TO_EXTENSION[file.type];
  if (!ext) {
    throw new Error('Please choose a JPEG, PNG, or WebP avatar image.');
  }
  if (file.size > MAX_AVATAR_SIZE_BYTES) {
    throw new Error('Avatar image must be 2 MB or smaller.');
  }

  const path = `${userId}/avatar.${ext}`;
  const { error: uploadError } = await client.storage
    .from(AVATARS_BUCKET)
    .upload(path, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Avatar upload failed: ${uploadError.message}`);
  }

  const { data } = client.storage.from(AVATARS_BUCKET).getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

export async function getMyContributionStats(
  client: FixMyCityClient
): Promise<{ reportsApproved: number; issuesResolved: number }> {
  const { data, error } = await client.rpc('get_my_contribution_stats');
  if (error || !data || data.length === 0) {
    return { reportsApproved: 0, issuesResolved: 0 };
  }
  const row = data[0]!;
  return {
    reportsApproved: Number(row.reports_approved ?? 0),
    issuesResolved: Number(row.issues_resolved ?? 0),
  };
}

export async function getReporterLeaderboard(
  client: FixMyCityClient,
  limitCount = 25
): Promise<LeaderboardEntry[]> {
  const { data, error } = await client.rpc('get_reporter_leaderboard', {
    limit_count: limitCount,
  });
  if (error) throw new Error(`Failed to load reporter leaderboard: ${error.message}`);
  return data ?? [];
}

export async function getSolverLeaderboard(
  client: FixMyCityClient,
  limitCount = 25
): Promise<LeaderboardEntry[]> {
  const { data, error } = await client.rpc('get_solver_leaderboard', {
    limit_count: limitCount,
  });
  if (error) throw new Error(`Failed to load solver leaderboard: ${error.message}`);
  return data ?? [];
}

export async function submitCommunitySolution(
  client: FixMyCityClient,
  input: {
    issueId: string;
    image: File | Blob;
    note?: string;
    solveAnonymously?: boolean;
  },
  config: SubmitIssueEndpointConfig
): Promise<{ solution: IssueSolutionRow; message: string; reason: string }> {
  if (!input.image) {
    throw new SubmitIssueError(
      'Please upload an after-photo proving the issue is solved.',
      'IMAGE_REQUIRED'
    );
  }
  if (!MIME_TO_EXTENSION[input.image.type]) {
    throw new SubmitIssueError(
      'Unsupported image format. Use JPEG, PNG, or WebP.',
      'INVALID_IMAGE_FORMAT'
    );
  }
  if (input.image.size > MAX_IMAGE_SIZE_BYTES) {
    throw new SubmitIssueError(
      'Proof photo must be 5 MB or smaller.',
      'IMAGE_TOO_LARGE'
    );
  }

  const formData = new FormData();
  formData.append('issue_id', input.issueId);
  if (input.note?.trim()) formData.append('note', input.note.trim());
  formData.append(
    'solve_anonymously',
    input.solveAnonymously ? 'true' : 'false'
  );
  const fileName =
    input.image instanceof File
      ? input.image.name
      : `solution.${MIME_TO_EXTENSION[input.image.type] ?? 'jpg'}`;
  formData.append('image', input.image, fileName);

  const { data: sessionData } = await client.auth.getSession();
  const bearerToken = sessionData.session?.access_token ?? config.publishableKey;
  const endpoint = `${config.supabaseUrl.replace(/\/$/, '')}/functions/v1/submit-resolution`;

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
    throw new SubmitIssueError(
      typeof payload.error === 'string'
        ? payload.error
        : `Failed to submit solution (HTTP ${response.status}).`,
      typeof payload.code === 'string' ? payload.code : 'SUBMIT_FAILED'
    );
  }

  return {
    solution: payload.solution as IssueSolutionRow,
    message:
      typeof payload.message === 'string'
        ? payload.message
        : 'Solution submitted for verification!',
    reason: typeof payload.reason === 'string' ? payload.reason : '',
  };
}

export async function listPendingSolutions(
  client: FixMyCityClient
): Promise<IssueSolutionRow[]> {
  const { data, error } = await client
    .from('issue_solutions')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to load pending solutions: ${error.message}`);
  }
  return data ?? [];
}

export async function getSolutionProofSignedUrl(
  client: FixMyCityClient,
  proofPath: string
): Promise<string | null> {
  const { data, error } = await client.storage
    .from(SOLUTION_IMAGES_BUCKET)
    .createSignedUrl(proofPath, 3600);
  if (error) return null;
  return data.signedUrl;
}

export async function approveSolution(
  client: FixMyCityClient,
  solution: IssueSolutionRow,
  reviewNote?: string
): Promise<IssueRow> {
  const { data: blob, error: downloadError } = await client.storage
    .from(SOLUTION_IMAGES_BUCKET)
    .download(solution.proof_path);

  if (downloadError || !blob) {
    throw new Error(
      `Failed to load solution proof photo: ${downloadError?.message ?? 'missing'}`
    );
  }

  const ext = MIME_TO_EXTENSION[blob.type] ?? 'jpg';
  const publicPath = `issues/sol-${crypto.randomUUID()}.${ext}`;

  const { error: uploadError } = await client.storage
    .from(ISSUE_IMAGES_BUCKET)
    .upload(publicPath, blob, {
      contentType: blob.type || 'image/jpeg',
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Failed to publish proof photo: ${uploadError.message}`);
  }

  const { data: urlData } = client.storage
    .from(ISSUE_IMAGES_BUCKET)
    .getPublicUrl(publicPath);

  const { data: updatedIssue, error: rpcError } = await client.rpc(
    'approve_issue_solution',
    {
      p_solution_id: solution.id,
      p_public_proof_path: publicPath,
      p_public_proof_url: urlData.publicUrl,
      p_review_note: reviewNote?.trim() || null,
    }
  );

  if (rpcError) {
    await client.storage
      .from(ISSUE_IMAGES_BUCKET)
      .remove([publicPath])
      .catch(() => {});
    throw new Error(`Failed to approve solution: ${rpcError.message}`);
  }

  await client.storage
    .from(SOLUTION_IMAGES_BUCKET)
    .remove([solution.proof_path])
    .catch(() => {});

  return updatedIssue;
}

export async function rejectSolution(
  client: FixMyCityClient,
  solution: IssueSolutionRow,
  reviewNote?: string
): Promise<void> {
  const { data: authData } = await client.auth.getUser();
  const { error } = await client
    .from('issue_solutions')
    .update({
      status: 'rejected',
      reviewed_by: authData.user?.id ?? null,
      reviewed_at: new Date().toISOString(),
      review_note: reviewNote?.trim() || 'Marked as not resolved yet.',
    })
    .eq('id', solution.id);

  if (error) {
    throw new Error(`Failed to reject solution: ${error.message}`);
  }

  await client.storage
    .from(SOLUTION_IMAGES_BUCKET)
    .remove([solution.proof_path])
    .catch(() => {});
}

export async function tagIssueAccuracy(
  client: FixMyCityClient,
  issueId: string,
  tag: AccuracyTag,
  note?: string
): Promise<IssueRow> {
  const { data: authData } = await client.auth.getUser();
  const { data, error } = await client
    .from('issues')
    .update({
      accuracy_tag: tag,
      accuracy_note: note?.trim() || null,
      tagged_by: authData.user?.id ?? null,
      tagged_at: new Date().toISOString(),
    })
    .eq('id', issueId)
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to tag issue accuracy: ${error.message}`);
  }
  return data;
}

export async function adminListUsers(
  client: FixMyCityClient
): Promise<AdminUserEntry[]> {
  const { data, error } = await client.rpc('admin_list_users');
  if (error) {
    throw new Error(`Failed to load users (Master Admin required): ${error.message}`);
  }
  return data ?? [];
}

export async function adminSetUserRole(
  client: FixMyCityClient,
  targetUserId: string,
  newRole: UserRole
): Promise<ProfileRow> {
  const { data, error } = await client.rpc('admin_set_user_role', {
    target_user_id: targetUserId,
    new_role: newRole,
  });
  if (error) {
    throw new Error(`Failed to update user role: ${error.message}`);
  }
  return data;
}

export interface CreateTeamMemberInput {
  full_name: string;
  email: string;
  role: UserRole;
  display_tag?: string | null;
  mode: 'password' | 'invite';
  password?: string;
  organization?: string;
  city?: string;
  phone?: string;
}

export async function adminSetUserTag(
  client: FixMyCityClient,
  targetUserId: string,
  newTag: string
): Promise<ProfileRow> {
  const { data, error } = await client.rpc('admin_set_user_tag', {
    target_user_id: targetUserId,
    new_tag: newTag,
  });
  if (error) {
    throw new Error(`Failed to update display tag: ${error.message}`);
  }
  return data;
}

export async function adminCreateTeamMember(
  client: FixMyCityClient,
  input: CreateTeamMemberInput,
  config: SubmitIssueEndpointConfig
): Promise<{ message: string; user: ProfileRow & { email: string } }> {
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('You must be signed in as Master Admin.');
  }

  const endpoint = `${config.supabaseUrl.replace(/\/$/, '')}/functions/v1/admin-create-user`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.publishableKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    throw new Error(
      typeof payload.error === 'string'
        ? payload.error
        : `Failed to add team member (HTTP ${response.status}).`
    );
  }

  return {
    message:
      typeof payload.message === 'string'
        ? payload.message
        : 'Team member added successfully.',
    user: payload.user as ProfileRow & { email: string },
  };
}
