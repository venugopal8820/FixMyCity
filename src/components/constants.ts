import type {
  AccuracyTag,
  IssueCategory,
  IssueStatus,
  UserRole,
} from '../lib/database.types';

export interface RoleMeta {
  value: UserRole;
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
  description: string;
}

export const ROLES: RoleMeta[] = [
  {
    value: 'citizen',
    label: 'Citizen / Volunteer',
    shortLabel: 'Citizen',
    color: '#575047',
    bg: '#F0EBE2',
    border: '#D6CCBD',
    description: 'Reports and solves issues; appears on public leaderboards.',
  },
  {
    value: 'tester',
    label: 'Tester',
    shortLabel: 'Tester',
    color: '#6B4828',
    bg: '#F5EFE8',
    border: '#DBCBB8',
    description: 'Tags accuracy, reviews AI-flagged photos, verifies solutions.',
  },
  {
    value: 'ngo',
    label: 'NGO Partner',
    shortLabel: 'NGO',
    color: '#2F5D46',
    bg: '#EAF2ED',
    border: '#BDD4C6',
    description: 'Addresses issues, tags accuracy, updates status & verifies solutions.',
  },
  {
    value: 'govt_official',
    label: 'Govt Official',
    shortLabel: 'Govt',
    color: '#8F5B0B',
    bg: '#FCF5E4',
    border: '#EAD5A4',
    description: 'Official municipal handler; updates status & verifies solutions.',
  },
  {
    value: 'master_admin',
    label: 'Master Admin',
    shortLabel: 'Master Admin',
    color: '#9C3B1C',
    bg: '#FBECE6',
    border: '#E9C2B3',
    description: 'Full control over all roles, admins, users, and deletions.',
  },
];

export const ROLE_MAP: Record<UserRole, RoleMeta> = Object.fromEntries(
  ROLES.map((r) => [r.value, r])
) as Record<UserRole, RoleMeta>;

export function getDefaultDisplayTag(role: UserRole): string | null {
  switch (role) {
    case 'master_admin':
      return 'ADMIN';
    case 'govt_official':
      return 'GOVT';
    case 'ngo':
      return 'NGO';
    case 'tester':
      return 'TESTER';
    default:
      return null;
  }
}

export function getDisplayTagLabel(
  role: UserRole | undefined | null,
  displayTag: string | undefined | null
): string | null {
  const custom = displayTag?.trim();
  if (custom) return custom;
  if (!role) return null;
  return getDefaultDisplayTag(role);
}

export interface AccuracyMeta {
  value: AccuracyTag;
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
}

export const ACCURACY_TAGS: AccuracyMeta[] = [
  {
    value: 'unverified',
    label: 'Unverified',
    shortLabel: 'Unverified',
    color: '#575047',
    bg: '#F0EBE2',
    border: '#D6CCBD',
  },
  {
    value: 'accurate',
    label: 'Verified Accurate',
    shortLabel: 'Accurate',
    color: '#28523D',
    bg: '#E8F1EC',
    border: '#B8D0C2',
  },
  {
    value: 'needs_review',
    label: 'Needs Review',
    shortLabel: 'Check',
    color: '#8C580B',
    bg: '#FBF3DE',
    border: '#E5CFA0',
  },
  {
    value: 'incorrect',
    label: 'Incorrect / Fake',
    shortLabel: 'Incorrect',
    color: '#A12D24',
    bg: '#FCEEEB',
    border: '#ECC4BD',
  },
];

export const ACCURACY_TAG_MAP: Record<AccuracyTag, AccuracyMeta> =
  Object.fromEntries(ACCURACY_TAGS.map((t) => [t.value, t])) as Record<
    AccuracyTag,
    AccuracyMeta
  >;

export function isStaffRole(role: UserRole | undefined | null): boolean {
  return (
    role === 'master_admin' ||
    role === 'tester' ||
    role === 'ngo' ||
    role === 'govt_official'
  );
}

export function isOfficialSolverRole(
  role: UserRole | undefined | null
): boolean {
  return (
    role === 'master_admin' || role === 'ngo' || role === 'govt_official'
  );
}

export function getBadgeTier(score: number, kind: 'reporter' | 'solver'): string {
  if (score >= 25) return kind === 'solver' ? 'City Hero' : 'Civic Legend';
  if (score >= 10) return kind === 'solver' ? 'Change Champion' : 'City Guardian';
  if (score >= 5) return kind === 'solver' ? 'Field Volunteer' : 'Street Scout';
  return kind === 'solver' ? 'First Fixer' : 'Civic Starter';
}

export interface CategoryMeta {
  value: IssueCategory;
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
}

// Editorial earth-and-signal palette — intentionally zero blue or purple hues.
export const CATEGORIES: CategoryMeta[] = [
  {
    value: 'pothole',
    label: 'Pothole',
    shortLabel: 'Pothole',
    color: '#9A3412',
    bg: '#FBF0E9',
    border: '#E9CBB8',
  },
  {
    value: 'garbage',
    label: 'Garbage & Waste',
    shortLabel: 'Waste',
    color: '#4D6320',
    bg: '#F2F5E9',
    border: '#D0D9B7',
  },
  {
    value: 'streetlight',
    label: 'Streetlight',
    shortLabel: 'Lights',
    color: '#8F5B0B',
    bg: '#FCF5E4',
    border: '#EAD5A4',
  },
  {
    value: 'water_leak',
    label: 'Water Leak',
    shortLabel: 'Water',
    color: '#2F5D46',
    bg: '#EAF2ED',
    border: '#BDD4C6',
  },
  {
    value: 'drainage',
    label: 'Drainage',
    shortLabel: 'Drainage',
    color: '#6B4828',
    bg: '#F5EFE8',
    border: '#DBCBB8',
  },
  {
    value: 'road_damage',
    label: 'Road Damage',
    shortLabel: 'Road',
    color: '#A12D24',
    bg: '#FCEEEB',
    border: '#ECC4BD',
  },
  {
    value: 'traffic_signal',
    label: 'Traffic Signal',
    shortLabel: 'Signals',
    color: '#9B5312',
    bg: '#FCF2E7',
    border: '#EACCB0',
  },
  {
    value: 'other',
    label: 'Other Issue',
    shortLabel: 'Other',
    color: '#575047',
    bg: '#F0EBE2',
    border: '#D6CCBD',
  },
];

export const CATEGORY_MAP: Record<IssueCategory, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c])
) as Record<IssueCategory, CategoryMeta>;

export interface StatusMeta {
  value: IssueStatus;
  label: string;
  code: string;
  color: string;
  bg: string;
  border: string;
  dot: string;
}

export const STATUSES: StatusMeta[] = [
  {
    value: 'open',
    label: 'Open',
    code: 'OPEN',
    color: '#9C3B1C',
    bg: '#FBECE6',
    border: '#E9C2B3',
    dot: '#C44E2B',
  },
  {
    value: 'in_progress',
    label: 'In Progress',
    code: 'ACTIVE',
    color: '#8C580B',
    bg: '#FBF3DE',
    border: '#E5CFA0',
    dot: '#C27D16',
  },
  {
    value: 'resolved',
    label: 'Resolved',
    code: 'FIXED',
    color: '#28523D',
    bg: '#E8F1EC',
    border: '#B8D0C2',
    dot: '#2F684C',
  },
];

export const STATUS_MAP: Record<IssueStatus, StatusMeta> = Object.fromEntries(
  STATUSES.map((s) => [s.value, s])
) as Record<IssueStatus, StatusMeta>;

export interface FocusAreaConfig {
  name: string;
  query: string;
  center: [number, number];
  radiusMeters: number;
  /** Nominatim viewbox bias: [west, north, east, south] covering greater Hyderabad */
  viewbox: string;
}

export const FOCUS_AREA: FocusAreaConfig = {
  name: 'Meerpet',
  query: 'Meerpet, Rangareddy, Telangana, India',
  center: [17.32267, 78.53093],
  radiusMeters: 1300,
  /** Tight Nominatim viewbox bias: [west, north, east, south] matching trimmed Meerpet polygon */
  viewbox: '78.516,17.337,78.541,17.312',
};

export const DEFAULT_MAP_CENTER: [number, number] = FOCUS_AREA.center;

export function formatTicketCode(id: string): string {
  return `FMC-${id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatEditionDate(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
