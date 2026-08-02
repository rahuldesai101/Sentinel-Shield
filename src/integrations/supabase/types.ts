export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      global_threat_graph: {
        Row: {
          category: string
          confirmations: number
          created_at: string
          disputes: number
          first_seen: string
          id: string
          last_seen: string
          pattern_hash: string
          risk_level: string
          sightings: number
          signature_preview: string
          signature_type: string
          threat_score: number
          updated_at: string
        }
        Insert: {
          category?: string
          confirmations?: number
          created_at?: string
          disputes?: number
          first_seen?: string
          id?: string
          last_seen?: string
          pattern_hash: string
          risk_level?: string
          sightings?: number
          signature_preview?: string
          signature_type?: string
          threat_score?: number
          updated_at?: string
        }
        Update: {
          category?: string
          confirmations?: number
          created_at?: string
          disputes?: number
          first_seen?: string
          id?: string
          last_seen?: string
          pattern_hash?: string
          risk_level?: string
          sightings?: number
          signature_preview?: string
          signature_type?: string
          threat_score?: number
          updated_at?: string
        }
        Relationships: []
      }
      honeypot_payloads: {
        Row: {
          canary_token: string | null
          created_at: string
          id: string
          notes: string | null
          payload: Json
          scan_id: string
          status: string
          strategy: string
          updated_at: string
          user_id: string
        }
        Insert: {
          canary_token?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          payload?: Json
          scan_id: string
          status?: string
          strategy: string
          updated_at?: string
          user_id: string
        }
        Update: {
          canary_token?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          payload?: Json
          scan_id?: string
          status?: string
          strategy?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "honeypot_payloads_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: false
            referencedRelation: "scan_history"
            referencedColumns: ["id"]
          },
        ]
      }
      org_memberships: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          org_id: string
          role: Database["public"]["Enums"]["org_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          org_id: string
          role?: Database["public"]["Enums"]["org_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          org_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_memberships_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      rate_limit_events: {
        Row: {
          bucket: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          bucket: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      scan_history: {
        Row: {
          blocked_by_graph: boolean
          category: string
          confidence: number
          created_at: string
          defense_log: Json
          defense_status: string
          defense_strategy: string | null
          error_message: string | null
          explanation: string
          feedback_at: string | null
          feedback_comments: string | null
          id: string
          input_full: string | null
          input_preview: string
          input_type: string
          is_false_positive: boolean | null
          is_spam: boolean
          risk_level: string
          status: string
          suggested_actions: Json
          suspicious_phrases: Json
          threat_hash: string | null
          user_id: string
        }
        Insert: {
          blocked_by_graph?: boolean
          category: string
          confidence: number
          created_at?: string
          defense_log?: Json
          defense_status?: string
          defense_strategy?: string | null
          error_message?: string | null
          explanation: string
          feedback_at?: string | null
          feedback_comments?: string | null
          id?: string
          input_full?: string | null
          input_preview: string
          input_type: string
          is_false_positive?: boolean | null
          is_spam: boolean
          risk_level: string
          status?: string
          suggested_actions?: Json
          suspicious_phrases?: Json
          threat_hash?: string | null
          user_id: string
        }
        Update: {
          blocked_by_graph?: boolean
          category?: string
          confidence?: number
          created_at?: string
          defense_log?: Json
          defense_status?: string
          defense_strategy?: string | null
          error_message?: string | null
          explanation?: string
          feedback_at?: string | null
          feedback_comments?: string | null
          id?: string
          input_full?: string | null
          input_preview?: string
          input_type?: string
          is_false_positive?: boolean | null
          is_spam?: boolean
          risk_level?: string
          status?: string
          suggested_actions?: Json
          suspicious_phrases?: Json
          threat_hash?: string | null
          user_id?: string
        }
        Relationships: []
      }
      simulation_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          org_id: string
          simulation_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          org_id: string
          simulation_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          org_id?: string
          simulation_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "simulation_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "simulation_events_simulation_id_fkey"
            columns: ["simulation_id"]
            isOneToOne: false
            referencedRelation: "simulations"
            referencedColumns: ["id"]
          },
        ]
      }
      simulations: {
        Row: {
          body: string
          channel: string
          created_at: string
          created_by: string
          difficulty: string
          id: string
          lure_label: string
          micro_lesson: Json
          name: string
          org_id: string
          red_flags: Json
          sender_label: string
          status: string
          subject: string
          updated_at: string
          vector_category: string
        }
        Insert: {
          body?: string
          channel?: string
          created_at?: string
          created_by: string
          difficulty?: string
          id?: string
          lure_label?: string
          micro_lesson?: Json
          name: string
          org_id: string
          red_flags?: Json
          sender_label?: string
          status?: string
          subject?: string
          updated_at?: string
          vector_category?: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          created_by?: string
          difficulty?: string
          id?: string
          lure_label?: string
          micro_lesson?: Json
          name?: string
          org_id?: string
          red_flags?: Json
          sender_label?: string
          status?: string
          subject?: string
          updated_at?: string
          vector_category?: string
        }
        Relationships: [
          {
            foreignKeyName: "simulations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      threat_graph_votes: {
        Row: {
          created_at: string
          id: string
          threat_id: string
          updated_at: string
          user_id: string
          vote: string
        }
        Insert: {
          created_at?: string
          id?: string
          threat_id: string
          updated_at?: string
          user_id: string
          vote: string
        }
        Update: {
          created_at?: string
          id?: string
          threat_id?: string
          updated_at?: string
          user_id?: string
          vote?: string
        }
        Relationships: [
          {
            foreignKeyName: "threat_graph_votes_threat_id_fkey"
            columns: ["threat_id"]
            isOneToOne: false
            referencedRelation: "global_threat_graph"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      broadcast_threat: {
        Args: {
          _category: string
          _hash: string
          _preview: string
          _risk_level: string
          _signature_type: string
        }
        Returns: {
          category: string
          confirmations: number
          created_at: string
          disputes: number
          first_seen: string
          id: string
          last_seen: string
          pattern_hash: string
          risk_level: string
          sightings: number
          signature_preview: string
          signature_type: string
          threat_score: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "global_threat_graph"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_rate_limit: {
        Args: { _bucket: string; _limit: number; _window_seconds: number }
        Returns: Json
      }
      create_organization: {
        Args: { _name: string }
        Returns: {
          created_at: string
          id: string
          name: string
          owner_id: string
          slug: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      is_org_admin: { Args: { _org: string }; Returns: boolean }
      is_org_member: { Args: { _org: string }; Returns: boolean }
      lookup_threat_hashes: {
        Args: { _hashes: string[] }
        Returns: {
          category: string
          confirmations: number
          created_at: string
          disputes: number
          first_seen: string
          id: string
          last_seen: string
          pattern_hash: string
          risk_level: string
          sightings: number
          signature_preview: string
          signature_type: string
          threat_score: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "global_threat_graph"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      vote_threat: {
        Args: { _hash: string; _vote: string }
        Returns: {
          category: string
          confirmations: number
          created_at: string
          disputes: number
          first_seen: string
          id: string
          last_seen: string
          pattern_hash: string
          risk_level: string
          sightings: number
          signature_preview: string
          signature_type: string
          threat_score: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "global_threat_graph"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      org_role: "admin" | "member"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      org_role: ["admin", "member"],
    },
  },
} as const
