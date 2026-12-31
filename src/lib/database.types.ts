export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole =
  | 'citizen'
  | 'tester'
  | 'ngo'
  | 'govt_official'
  | 'master_admin';

export type AccuracyTag =
  | 'unverified'
  | 'accurate'
  | 'needs_review'
  | 'incorrect';

export type IssueCategory =
  | 'pothole'
  | 'garbage'
  | 'streetlight'
  | 'water_leak'
  | 'drainage'
  | 'road_damage'
  | 'traffic_signal'
  | 'other';

export type IssueStatus = 'open' | 'in_progress' | 'resolved';
export type VerificationStatus = 'approved' | 'pending_review' | 'rejected';

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '17.2';
  };
  public: {
    Tables: {
      contribution_ledger: {
        Row: {
          contribution_type: 'report_approved' | 'issue_resolved';
          created_at: string;
          id: string;
          issue_id: string | null;
          user_id: string;
        };
        Insert: {
          contribution_type: 'report_approved' | 'issue_resolved';
          created_at?: string;
          id?: string;
          issue_id?: string | null;
          user_id: string;
        };
        Update: {
          contribution_type?: 'report_approved' | 'issue_resolved';
          created_at?: string;
          id?: string;
          issue_id?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      issue_solutions: {
        Row: {
          ai_confidence: number | null;
          ai_reason: string | null;
          created_at: string;
          id: string;
          issue_id: string;
          note: string | null;
          proof_path: string;
          proof_sha256: string;
          proof_url: string | null;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          solver_id: string | null;
          status: 'pending' | 'approved' | 'rejected';
        };
        Insert: {
          ai_confidence?: number | null;
          ai_reason?: string | null;
          created_at?: string;
          id?: string;
          issue_id: string;
          note?: string | null;
          proof_path: string;
          proof_sha256: string;
          proof_url?: string | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          solver_id?: string | null;
          status?: 'pending' | 'approved' | 'rejected';
        };
        Update: {
          ai_confidence?: number | null;
          ai_reason?: string | null;
          created_at?: string;
          id?: string;
          issue_id?: string;
          note?: string | null;
          proof_path?: string;
          proof_sha256?: string;
          proof_url?: string | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          solver_id?: string | null;
          status?: 'pending' | 'approved' | 'rejected';
        };
        Relationships: [];
      };
      issues: {
        Row: {
          accuracy_note: string | null;
          accuracy_tag: AccuracyTag;
          address: string;
          ai_confidence: number | null;
          ai_reason: string | null;
          category: IssueCategory;
          created_at: string;
          deleted_at: string | null;
          deleted_by: string | null;
          deleted_by_name: string | null;
          deleted_reason: string | null;
          description: string;
          id: string;
          image_path: string | null;
          image_sha256: string | null;
          image_url: string | null;
          landmark: string | null;
          latitude: number;
          longitude: number;
          reporter_id: string | null;
          resolution_note: string | null;
          resolution_proof_path: string | null;
          resolution_proof_url: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          resolved_by_name: string | null;
          resolved_by_type: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: IssueStatus;
          status_note: string | null;
          tagged_at: string | null;
          tagged_by: string | null;
          title: string;
          updated_at: string;
          verification_status: VerificationStatus;
        };
        Insert: {
          accuracy_note?: string | null;
          accuracy_tag?: AccuracyTag;
          address: string;
          ai_confidence?: number | null;
          ai_reason?: string | null;
          category?: IssueCategory;
          created_at?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          deleted_by_name?: string | null;
          deleted_reason?: string | null;
          description: string;
          id?: string;
          image_path?: string | null;
          image_sha256?: string | null;
          image_url?: string | null;
          landmark?: string | null;
          latitude: number;
          longitude: number;
          reporter_id?: string | null;
          resolution_note?: string | null;
          resolution_proof_path?: string | null;
          resolution_proof_url?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          resolved_by_name?: string | null;
          resolved_by_type?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: IssueStatus;
          status_note?: string | null;
          tagged_at?: string | null;
          tagged_by?: string | null;
          title: string;
          updated_at?: string;
          verification_status?: VerificationStatus;
        };
        Update: {
          accuracy_note?: string | null;
          accuracy_tag?: AccuracyTag;
          address?: string;
          ai_confidence?: number | null;
          ai_reason?: string | null;
          category?: IssueCategory;
          created_at?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          deleted_by_name?: string | null;
          deleted_reason?: string | null;
          description?: string;
          id?: string;
          image_path?: string | null;
          image_sha256?: string | null;
          image_url?: string | null;
          landmark?: string | null;
          latitude?: number;
          longitude?: number;
          reporter_id?: string | null;
          resolution_note?: string | null;
          resolution_proof_path?: string | null;
          resolution_proof_url?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          resolved_by_name?: string | null;
          resolved_by_type?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: IssueStatus;
          status_note?: string | null;
          tagged_at?: string | null;
          tagged_by?: string | null;
          title?: string;
          updated_at?: string;
          verification_status?: VerificationStatus;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          bio: string | null;
          city: string | null;
          created_at: string;
          display_tag: string | null;
          full_name: string | null;
          id: string;
          organization: string | null;
          phone: string | null;
          role: UserRole;
          show_on_leaderboard: boolean;
          updated_at: string;
        };
        Insert: {
          avatar_url?: string | null;
          bio?: string | null;
          city?: string | null;
          created_at?: string;
          display_tag?: string | null;
          full_name?: string | null;
          id: string;
          organization?: string | null;
          phone?: string | null;
          role?: UserRole;
          show_on_leaderboard?: boolean;
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          bio?: string | null;
          city?: string | null;
          created_at?: string;
          display_tag?: string | null;
          full_name?: string | null;
          id?: string;
          organization?: string | null;
          phone?: string | null;
          role?: UserRole;
          show_on_leaderboard?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_list_users: {
        Args: Record<string, never>;
        Returns: {
          avatar_url: string | null;
          bio: string | null;
          city: string | null;
          created_at: string;
          display_tag: string | null;
          email: string;
          full_name: string | null;
          id: string;
          issues_resolved: number;
          organization: string | null;
          phone: string | null;
          reports_approved: number;
          role: UserRole;
          show_on_leaderboard: boolean;
        }[];
      };
      admin_set_user_role: {
        Args: {
          new_role: UserRole;
          target_user_id: string;
        };
        Returns: Database['public']['Tables']['profiles']['Row'];
      };
      admin_set_user_tag: {
        Args: {
          new_tag: string;
          target_user_id: string;
        };
        Returns: Database['public']['Tables']['profiles']['Row'];
      };
      approve_issue_solution: {
        Args: {
          p_public_proof_path: string;
          p_public_proof_url: string;
          p_review_note?: string | null;
          p_solution_id: string;
        };
        Returns: Database['public']['Tables']['issues']['Row'];
      };
      get_my_contribution_stats: {
        Args: Record<string, never>;
        Returns: {
          issues_resolved: number;
          reports_approved: number;
        }[];
      };
      get_reporter_leaderboard: {
        Args: {
          limit_count?: number;
        };
        Returns: {
          avatar_url: string | null;
          city: string | null;
          display_name: string;
          organization: string | null;
          rank: number;
          score: number;
          user_id: string;
        }[];
      };
      get_solver_leaderboard: {
        Args: {
          limit_count?: number;
        };
        Returns: {
          avatar_url: string | null;
          city: string | null;
          display_name: string;
          organization: string | null;
          rank: number;
          score: number;
          user_id: string;
        }[];
      };
      move_issue_to_bin: {
        Args: {
          p_issue_id: string;
          p_reason?: string | null;
        };
        Returns: Database['public']['Tables']['issues']['Row'];
      };
      restore_issue_from_bin: {
        Args: {
          p_issue_id: string;
        };
        Returns: Database['public']['Tables']['issues']['Row'];
      };
    };
    Enums: {
      accuracy_tag: AccuracyTag;
      issue_category: IssueCategory;
      issue_status: IssueStatus;
      user_role: UserRole;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type IssueRow = Database['public']['Tables']['issues']['Row'];
export type IssueInsert = Database['public']['Tables']['issues']['Insert'];
export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type IssueSolutionRow = Database['public']['Tables']['issue_solutions']['Row'];
export type LeaderboardEntry =
  Database['public']['Functions']['get_reporter_leaderboard']['Returns'][number];
export type AdminUserEntry =
  Database['public']['Functions']['admin_list_users']['Returns'][number];
