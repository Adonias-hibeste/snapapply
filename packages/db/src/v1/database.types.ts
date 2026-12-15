export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      account_deletion_codes: {
        Row: {
          code_hash: string;
          expires_at: string;
          sent_in_window: number;
          tries: number;
          user_id: string;
          window_started_at: string;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          expires_at: string;
          sent_in_window?: number;
          tries?: number;
          user_id: string;
          window_started_at?: string;
        };
        Update: {
          code_hash?: string;
          expires_at?: string;
          sent_in_window?: number;
          tries?: number;
          user_id?: string;
          window_started_at?: string;
        };
        Relationships: [];
      };
      account_deletions: {
        Row: {
          deleted_at: string;
          files: number;
          had_subscription: boolean;
          id: string;
          workspaces: number;
        };
        ComputedFields: never;
        Insert: {
          deleted_at?: string;
          files: number;
          had_subscription: boolean;
          id?: string;
          workspaces: number;
        };
        Update: {
          deleted_at?: string;
          files?: number;
          had_subscription?: boolean;
          id?: string;
          workspaces?: number;
        };
        Relationships: [];
      };
      ai_runs: {
        Row: {
          cost_micro_usd: number;
          created_at: string;
          error_kind: string | null;
          first_token_ms: number | null;
          id: string;
          input_tokens: number;
          latency_ms: number;
          model: string;
          output_tokens: number;
          status: string;
          task: string;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cost_micro_usd?: number;
          created_at?: string;
          error_kind?: string | null;
          first_token_ms?: number | null;
          id?: string;
          input_tokens?: number;
          latency_ms: number;
          model: string;
          output_tokens?: number;
          status: string;
          task: string;
          workspace_id?: string | null;
        };
        Update: {
          cost_micro_usd?: number;
          created_at?: string;
          error_kind?: string | null;
          first_token_ms?: number | null;
          id?: string;
          input_tokens?: number;
          latency_ms?: number;
          model?: string;
          output_tokens?: number;
          status?: string;
          task?: string;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      applications: {
        Row: {
          connects: number | null;
          created_at: string;
          draft_channel: string | null;
          draft_error: string | null;
          draft_instruction: string | null;
          draft_kind: string | null;
          draft_status: Database["public"]["Enums"]["draft_status"] | null;
          id: string;
          job_id: string;
          lost_reason: string | null;
          platform: string | null;
          sent_at: string | null;
          stage: Database["public"]["Enums"]["application_stage"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          connects?: number | null;
          created_at?: string;
          draft_channel?: string | null;
          draft_error?: string | null;
          draft_instruction?: string | null;
          draft_kind?: string | null;
          draft_status?: Database["public"]["Enums"]["draft_status"] | null;
          id?: string;
          job_id: string;
          lost_reason?: string | null;
          platform?: string | null;
          sent_at?: string | null;
          stage?: Database["public"]["Enums"]["application_stage"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          connects?: number | null;
          created_at?: string;
          draft_channel?: string | null;
          draft_error?: string | null;
          draft_instruction?: string | null;
          draft_kind?: string | null;
          draft_status?: Database["public"]["Enums"]["draft_status"] | null;
          id?: string;
          job_id?: string;
          lost_reason?: string | null;
          platform?: string | null;
          sent_at?: string | null;
          stage?: Database["public"]["Enums"]["application_stage"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "applications_workspace_id_job_id_fkey";
            columns: ["workspace_id", "job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      audit_events: {
        Row: {
          action: string;
          actor_user_id: string | null;
          at: string;
          data: NonNullable<Json>;
          id: string;
          ip: unknown;
          target_id: string | null;
          target_type: string | null;
          user_agent: string | null;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_user_id?: string | null;
          at?: string;
          data?: NonNullable<Json>;
          id?: string;
          ip?: unknown;
          target_id?: string | null;
          target_type?: string | null;
          user_agent?: string | null;
          workspace_id?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string | null;
          at?: string;
          data?: NonNullable<Json>;
          id?: string;
          ip?: unknown;
          target_id?: string | null;
          target_type?: string | null;
          user_agent?: string | null;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_events: {
        Row: {
          event_id: string;
          event_type: string;
          occurred_at: string;
          received_at: string;
        };
        ComputedFields: never;
        Insert: {
          event_id: string;
          event_type: string;
          occurred_at: string;
          received_at?: string;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          occurred_at?: string;
          received_at?: string;
        };
        Relationships: [];
      };
      brand_kits: {
        Row: {
          accent: string;
          font_pair: string;
          logo_path: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accent?: string;
          font_pair?: string;
          logo_path?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          accent?: string;
          font_pair?: string;
          logo_path?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_kits_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      data_exports: {
        Row: {
          created_at: string;
          error: string | null;
          expires_at: string | null;
          finished_at: string | null;
          id: string;
          requested_by: string | null;
          size_bytes: number | null;
          status: string;
          storage_path: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          error?: string | null;
          expires_at?: string | null;
          finished_at?: string | null;
          id?: string;
          requested_by?: string | null;
          size_bytes?: number | null;
          status?: string;
          storage_path?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          error?: string | null;
          expires_at?: string | null;
          finished_at?: string | null;
          id?: string;
          requested_by?: string | null;
          size_bytes?: number | null;
          status?: string;
          storage_path?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "data_exports_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      deal_comments: {
        Row: {
          author_name: string;
          body: string;
          created_at: string;
          deal_send_id: string;
          doc_kind: Database["public"]["Enums"]["document_kind"] | null;
          id: string;
          resolved_at: string | null;
          visitor: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_name: string;
          body: string;
          created_at?: string;
          deal_send_id: string;
          doc_kind?: Database["public"]["Enums"]["document_kind"] | null;
          id?: string;
          resolved_at?: string | null;
          visitor?: string | null;
          workspace_id: string;
        };
        Update: {
          author_name?: string;
          body?: string;
          created_at?: string;
          deal_send_id?: string;
          doc_kind?: Database["public"]["Enums"]["document_kind"] | null;
          id?: string;
          resolved_at?: string | null;
          visitor?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_comments_workspace_id_deal_send_id_fkey";
            columns: ["workspace_id", "deal_send_id"];
            isOneToOne: false;
            referencedRelation: "deal_sends";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      deal_pack_versions: {
        Row: {
          created_at: string;
          created_by: string | null;
          data: NonNullable<Json>;
          deal_pack_id: string;
          id: string;
          restored_from: number | null;
          saved_at: string;
          source: Database["public"]["Enums"]["deal_version_source"];
          theme: Database["public"]["Enums"]["deal_theme"];
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          data: NonNullable<Json>;
          deal_pack_id: string;
          id?: string;
          restored_from?: number | null;
          saved_at?: string;
          source: Database["public"]["Enums"]["deal_version_source"];
          theme: Database["public"]["Enums"]["deal_theme"];
          version: number;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          data?: NonNullable<Json>;
          deal_pack_id?: string;
          id?: string;
          restored_from?: number | null;
          saved_at?: string;
          source?: Database["public"]["Enums"]["deal_version_source"];
          theme?: Database["public"]["Enums"]["deal_theme"];
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_pack_versions_workspace_id_deal_pack_id_fkey";
            columns: ["workspace_id", "deal_pack_id"];
            isOneToOne: false;
            referencedRelation: "deal_packs";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      deal_packs: {
        Row: {
          application_id: string;
          client_id: string | null;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          theme: Database["public"]["Enums"]["deal_theme"];
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          client_id?: string | null;
          created_at?: string;
          data: NonNullable<Json>;
          id?: string;
          theme?: Database["public"]["Enums"]["deal_theme"];
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          client_id?: string | null;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          theme?: Database["public"]["Enums"]["deal_theme"];
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_packs_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      deal_sends: {
        Row: {
          accepted_addons: string[] | null;
          accepted_at: string | null;
          accepted_name: string | null;
          accepted_visitor: string | null;
          application_id: string;
          client_addons: string[] | null;
          completed_at: string | null;
          copies_sent_at: string | null;
          created_at: string;
          created_by: string | null;
          data: NonNullable<Json>;
          deal_pack_id: string;
          deposit_received_at: string | null;
          deposit_received_by: string | null;
          documents: NonNullable<Json>;
          frozen_at: string | null;
          id: string;
          n: number;
          pdf_status: string | null;
          pdf_updated_at: string | null;
          share_link_id: string;
          signed_hash: string | null;
          signed_html: string | null;
          theme: Database["public"]["Enums"]["deal_theme"];
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_addons?: string[] | null;
          accepted_at?: string | null;
          accepted_name?: string | null;
          accepted_visitor?: string | null;
          application_id: string;
          client_addons?: string[] | null;
          completed_at?: string | null;
          copies_sent_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          data: NonNullable<Json>;
          deal_pack_id: string;
          deposit_received_at?: string | null;
          deposit_received_by?: string | null;
          documents: NonNullable<Json>;
          frozen_at?: string | null;
          id?: string;
          n: number;
          pdf_status?: string | null;
          pdf_updated_at?: string | null;
          share_link_id: string;
          signed_hash?: string | null;
          signed_html?: string | null;
          theme: Database["public"]["Enums"]["deal_theme"];
          workspace_id: string;
        };
        Update: {
          accepted_addons?: string[] | null;
          accepted_at?: string | null;
          accepted_name?: string | null;
          accepted_visitor?: string | null;
          application_id?: string;
          client_addons?: string[] | null;
          completed_at?: string | null;
          copies_sent_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          data?: NonNullable<Json>;
          deal_pack_id?: string;
          deposit_received_at?: string | null;
          deposit_received_by?: string | null;
          documents?: NonNullable<Json>;
          frozen_at?: string | null;
          id?: string;
          n?: number;
          pdf_status?: string | null;
          pdf_updated_at?: string | null;
          share_link_id?: string;
          signed_hash?: string | null;
          signed_html?: string | null;
          theme?: Database["public"]["Enums"]["deal_theme"];
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_sends_share_link_id_fkey";
            columns: ["share_link_id"];
            isOneToOne: false;
            referencedRelation: "share_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deal_sends_workspace_id_deal_pack_id_fkey";
            columns: ["workspace_id", "deal_pack_id"];
            isOneToOne: false;
            referencedRelation: "deal_packs";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      deal_sign_codes: {
        Row: {
          attempts: number;
          code_hash: string;
          created_at: string;
          deal_send_id: string;
          email: string;
          expires_at: string;
          id: string;
          ip: unknown;
          used_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash: string;
          created_at?: string;
          deal_send_id: string;
          email: string;
          expires_at: string;
          id?: string;
          ip?: unknown;
          used_at?: string | null;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          code_hash?: string;
          created_at?: string;
          deal_send_id?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          ip?: unknown;
          used_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_sign_codes_workspace_id_deal_send_id_fkey";
            columns: ["workspace_id", "deal_send_id"];
            isOneToOne: false;
            referencedRelation: "deal_sends";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      deal_signatures: {
        Row: {
          code_verified_at: string | null;
          consent: string;
          deal_send_id: string;
          drawing: string | null;
          email: string;
          id: string;
          ip: unknown;
          method: string;
          name: string;
          party: Database["public"]["Enums"]["signer_party"];
          signed_at: string;
          user_agent: string | null;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_verified_at?: string | null;
          consent: string;
          deal_send_id: string;
          drawing?: string | null;
          email: string;
          id?: string;
          ip?: unknown;
          method: string;
          name: string;
          party: Database["public"]["Enums"]["signer_party"];
          signed_at?: string;
          user_agent?: string | null;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          code_verified_at?: string | null;
          consent?: string;
          deal_send_id?: string;
          drawing?: string | null;
          email?: string;
          id?: string;
          ip?: unknown;
          method?: string;
          name?: string;
          party?: Database["public"]["Enums"]["signer_party"];
          signed_at?: string;
          user_agent?: string | null;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_signatures_workspace_id_deal_send_id_fkey";
            columns: ["workspace_id", "deal_send_id"];
            isOneToOne: false;
            referencedRelation: "deal_sends";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      deal_signed_pdfs: {
        Row: {
          created_at: string;
          deal_send_id: string;
          pdf: string;
          sha256: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deal_send_id: string;
          pdf: string;
          sha256?: never;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          deal_send_id?: string;
          pdf?: string;
          sha256?: never;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deal_signed_pdfs_deal_send_id_fkey";
            columns: ["deal_send_id"];
            isOneToOne: true;
            referencedRelation: "deal_sends";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deal_signed_pdfs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      document_versions: {
        Row: {
          content: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          document_id: string;
          draft_version: number | null;
          id: string;
          label: string | null;
          restored_from: number | null;
          saved_at: string;
          source: Database["public"]["Enums"]["document_version_source"];
          subject: string | null;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          content: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          document_id: string;
          draft_version?: number | null;
          id?: string;
          label?: string | null;
          restored_from?: number | null;
          saved_at?: string;
          source: Database["public"]["Enums"]["document_version_source"];
          subject?: string | null;
          version: number;
          workspace_id: string;
        };
        Update: {
          content?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          document_id?: string;
          draft_version?: number | null;
          id?: string;
          label?: string | null;
          restored_from?: number | null;
          saved_at?: string;
          source?: Database["public"]["Enums"]["document_version_source"];
          subject?: string | null;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_versions_workspace_id_document_id_fkey";
            columns: ["workspace_id", "document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      documents: {
        Row: {
          application_id: string;
          content: NonNullable<Json>;
          created_at: string;
          draft_version: number | null;
          id: string;
          kind: Database["public"]["Enums"]["document_kind"];
          subject: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          content: NonNullable<Json>;
          created_at?: string;
          draft_version?: number | null;
          id?: string;
          kind?: Database["public"]["Enums"]["document_kind"];
          subject?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          content?: NonNullable<Json>;
          created_at?: string;
          draft_version?: number | null;
          id?: string;
          kind?: Database["public"]["Enums"]["document_kind"];
          subject?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "documents_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      drafts: {
        Row: {
          application_id: string;
          channel: string;
          content: NonNullable<Json>;
          created_at: string;
          id: string;
          instruction: string | null;
          kind: string;
          model: string | null;
          quality: NonNullable<Json>;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          channel: string;
          content: NonNullable<Json>;
          created_at?: string;
          id?: string;
          instruction?: string | null;
          kind: string;
          model?: string | null;
          quality?: NonNullable<Json>;
          version: number;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          channel?: string;
          content?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          instruction?: string | null;
          kind?: string;
          model?: string | null;
          quality?: NonNullable<Json>;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "drafts_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      email_sends: {
        Row: {
          application_id: string;
          created_at: string;
          document_id: string;
          document_version: number;
          error: string | null;
          finished_at: string | null;
          id: string;
          provider: string;
          provider_id: string | null;
          sent_by: string | null;
          status: string;
          subject: string;
          to_email: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          created_at?: string;
          document_id: string;
          document_version: number;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          provider: string;
          provider_id?: string | null;
          sent_by?: string | null;
          status?: string;
          subject: string;
          to_email: string;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          document_id?: string;
          document_version?: number;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          provider?: string;
          provider_id?: string | null;
          sent_by?: string | null;
          status?: string;
          subject?: string;
          to_email?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_sends_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_sends_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      fit_checks: {
        Row: {
          created_at: string;
          id: string;
          job_id: string;
          model: string | null;
          reasons: NonNullable<Json>;
          red_flags: NonNullable<Json>;
          score: number;
          verdict: Database["public"]["Enums"]["fit_verdict"];
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          job_id: string;
          model?: string | null;
          reasons?: NonNullable<Json>;
          red_flags?: NonNullable<Json>;
          score: number;
          verdict: Database["public"]["Enums"]["fit_verdict"];
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          job_id?: string;
          model?: string | null;
          reasons?: NonNullable<Json>;
          red_flags?: NonNullable<Json>;
          score?: number;
          verdict?: Database["public"]["Enums"]["fit_verdict"];
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fit_checks_workspace_id_job_id_fkey";
            columns: ["workspace_id", "job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      followups: {
        Row: {
          application_id: string;
          created_at: string;
          due_at: string;
          id: string;
          sequence: number;
          status: Database["public"]["Enums"]["followup_status"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          created_at?: string;
          due_at: string;
          id?: string;
          sequence: number;
          status?: Database["public"]["Enums"]["followup_status"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          due_at?: string;
          id?: string;
          sequence?: number;
          status?: Database["public"]["Enums"]["followup_status"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "followups_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      job_inputs: {
        Row: {
          created_at: string;
          id: string;
          job_id: string;
          kind: string;
          position: number;
          storage_path: string | null;
          text: string | null;
          url: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          job_id: string;
          kind: string;
          position?: number;
          storage_path?: string | null;
          text?: string | null;
          url?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          job_id?: string;
          kind?: string;
          position?: number;
          storage_path?: string | null;
          text?: string | null;
          url?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_inputs_workspace_id_job_id_fkey";
            columns: ["workspace_id", "job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      jobs: {
        Row: {
          budget_currency: string | null;
          budget_max_minor: number | null;
          budget_min_minor: number | null;
          budget_type: string | null;
          capture_error: string | null;
          capture_status: Database["public"]["Enums"]["capture_status"] | null;
          client_country: string | null;
          company: string | null;
          created_at: string;
          created_by: string | null;
          deadline: string | null;
          deliverables: string[];
          extraction: NonNullable<Json>;
          fit_error: string | null;
          fit_status: Database["public"]["Enums"]["fit_status"] | null;
          id: string;
          language: string | null;
          payment_verified: boolean | null;
          platform: string | null;
          screening_questions: string[];
          skills: string[];
          source: Database["public"]["Enums"]["job_source"];
          title: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          budget_currency?: string | null;
          budget_max_minor?: number | null;
          budget_min_minor?: number | null;
          budget_type?: string | null;
          capture_error?: string | null;
          capture_status?: Database["public"]["Enums"]["capture_status"] | null;
          client_country?: string | null;
          company?: string | null;
          created_at?: string;
          created_by?: string | null;
          deadline?: string | null;
          deliverables?: string[];
          extraction?: NonNullable<Json>;
          fit_error?: string | null;
          fit_status?: Database["public"]["Enums"]["fit_status"] | null;
          id?: string;
          language?: string | null;
          payment_verified?: boolean | null;
          platform?: string | null;
          screening_questions?: string[];
          skills?: string[];
          source: Database["public"]["Enums"]["job_source"];
          title?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          budget_currency?: string | null;
          budget_max_minor?: number | null;
          budget_min_minor?: number | null;
          budget_type?: string | null;
          capture_error?: string | null;
          capture_status?: Database["public"]["Enums"]["capture_status"] | null;
          client_country?: string | null;
          company?: string | null;
          created_at?: string;
          created_by?: string | null;
          deadline?: string | null;
          deliverables?: string[];
          extraction?: NonNullable<Json>;
          fit_error?: string | null;
          fit_status?: Database["public"]["Enums"]["fit_status"] | null;
          id?: string;
          language?: string | null;
          payment_verified?: boolean | null;
          platform?: string | null;
          screening_questions?: string[];
          skills?: string[];
          source?: Database["public"]["Enums"]["job_source"];
          title?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_sources: {
        Row: {
          body: string | null;
          content_hash: string | null;
          created_at: string;
          error: string | null;
          id: string;
          kind: string;
          label: string;
          read_at: string | null;
          reply_chat_id: number | null;
          status: string;
          storage_path: string | null;
          updated_at: string;
          url: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          content_hash?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind: string;
          label?: string;
          read_at?: string | null;
          reply_chat_id?: number | null;
          status?: string;
          storage_path?: string | null;
          updated_at?: string;
          url?: string | null;
          workspace_id: string;
        };
        Update: {
          body?: string | null;
          content_hash?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: string;
          label?: string;
          read_at?: string | null;
          reply_chat_id?: number | null;
          status?: string;
          storage_path?: string | null;
          updated_at?: string;
          url?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "knowledge_sources_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          created_at: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role?: Database["public"]["Enums"]["member_role"];
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          role?: Database["public"]["Enums"]["member_role"];
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          application_id: string | null;
          created_at: string;
          id: string;
          job_id: string | null;
          kind: Database["public"]["Enums"]["notification_kind"];
          read_at: string | null;
          title: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id?: string | null;
          created_at?: string;
          id?: string;
          job_id?: string | null;
          kind: Database["public"]["Enums"]["notification_kind"];
          read_at?: string | null;
          title: string;
          workspace_id: string;
        };
        Update: {
          application_id?: string | null;
          created_at?: string;
          id?: string;
          job_id?: string | null;
          kind?: Database["public"]["Enums"]["notification_kind"];
          read_at?: string | null;
          title?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_job_id_fkey";
            columns: ["workspace_id", "job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      portfolio_items: {
        Row: {
          built: string;
          client: string;
          created_at: string;
          id: string;
          image_paths: string[];
          key: string | null;
          links: NonNullable<Json>;
          period: string;
          position: number;
          problem: string;
          result: string;
          role: string;
          source_id: string | null;
          stack: string[];
          status: Database["public"]["Enums"]["proof_status"];
          tags: string[];
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          built?: string;
          client?: string;
          created_at?: string;
          id?: string;
          image_paths?: string[];
          key?: string | null;
          links?: NonNullable<Json>;
          period?: string;
          position?: number;
          problem?: string;
          result?: string;
          role?: string;
          source_id?: string | null;
          stack?: string[];
          status?: Database["public"]["Enums"]["proof_status"];
          tags?: string[];
          title: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          built?: string;
          client?: string;
          created_at?: string;
          id?: string;
          image_paths?: string[];
          key?: string | null;
          links?: NonNullable<Json>;
          period?: string;
          position?: number;
          problem?: string;
          result?: string;
          role?: string;
          source_id?: string | null;
          stack?: string[];
          status?: Database["public"]["Enums"]["proof_status"];
          tags?: string[];
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "portfolio_items_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "portfolio_items_workspace_id_source_id_fkey";
            columns: ["workspace_id", "source_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_sources";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      processed_updates: {
        Row: {
          at: string;
          update_id: number;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          update_id: number;
        };
        Update: {
          at?: string;
          update_id?: number;
        };
        Relationships: [];
      };
      profile_facts: {
        Row: {
          created_at: string;
          grouping: string;
          id: string;
          is_private: boolean;
          key: string;
          label: string;
          position: number;
          section: string;
          source_id: string | null;
          status: Database["public"]["Enums"]["proof_status"];
          updated_at: string;
          value: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          grouping?: string;
          id?: string;
          is_private?: boolean;
          key: string;
          label?: string;
          position?: number;
          section: string;
          source_id?: string | null;
          status?: Database["public"]["Enums"]["proof_status"];
          updated_at?: string;
          value: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          grouping?: string;
          id?: string;
          is_private?: boolean;
          key?: string;
          label?: string;
          position?: number;
          section?: string;
          source_id?: string | null;
          status?: Database["public"]["Enums"]["proof_status"];
          updated_at?: string;
          value?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profile_facts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_facts_workspace_id_source_id_fkey";
            columns: ["workspace_id", "source_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_sources";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          currency: string;
          display_name: string;
          headline: string | null;
          hourly_rate_minor: number | null;
          onboarded_at: string | null;
          project_minimum_minor: number | null;
          skills: string[];
          timezone: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency?: string;
          display_name?: string;
          headline?: string | null;
          hourly_rate_minor?: number | null;
          onboarded_at?: string | null;
          project_minimum_minor?: number | null;
          skills?: string[];
          timezone?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          currency?: string;
          display_name?: string;
          headline?: string | null;
          hourly_rate_minor?: number | null;
          onboarded_at?: string | null;
          project_minimum_minor?: number | null;
          skills?: string[];
          timezone?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      reviews: {
        Row: {
          author_name: string;
          author_title: string | null;
          body: string;
          created_at: string;
          id: string;
          portfolio_item_id: string | null;
          source_url: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_name: string;
          author_title?: string | null;
          body: string;
          created_at?: string;
          id?: string;
          portfolio_item_id?: string | null;
          source_url: string;
          workspace_id: string;
        };
        Update: {
          author_name?: string;
          author_title?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          portfolio_item_id?: string | null;
          source_url?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_workspace_id_portfolio_item_id_fkey";
            columns: ["workspace_id", "portfolio_item_id"];
            isOneToOne: false;
            referencedRelation: "portfolio_items";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      share_links: {
        Row: {
          application_id: string;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          expiry_notified_at: string | null;
          id: string;
          kind: string;
          project_ids: string[];
          revoked_at: string | null;
          scope: Database["public"]["Enums"]["share_scope"];
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          expiry_notified_at?: string | null;
          id?: string;
          kind?: string;
          project_ids?: string[];
          revoked_at?: string | null;
          scope?: Database["public"]["Enums"]["share_scope"];
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          expiry_notified_at?: string | null;
          id?: string;
          kind?: string;
          project_ids?: string[];
          revoked_at?: string | null;
          scope?: Database["public"]["Enums"]["share_scope"];
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "share_links_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      stage_events: {
        Row: {
          application_id: string;
          at: string;
          from_stage: Database["public"]["Enums"]["application_stage"] | null;
          id: string;
          source: string;
          to_stage: Database["public"]["Enums"]["application_stage"];
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          at?: string;
          from_stage?: Database["public"]["Enums"]["application_stage"] | null;
          id?: string;
          source?: string;
          to_stage: Database["public"]["Enums"]["application_stage"];
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          at?: string;
          from_stage?: Database["public"]["Enums"]["application_stage"] | null;
          id?: string;
          source?: string;
          to_stage?: Database["public"]["Enums"]["application_stage"];
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stage_events_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      subscriptions: {
        Row: {
          billing_interval: string | null;
          cancel_at: string | null;
          current_period_end: string | null;
          paddle_customer_id: string | null;
          paddle_subscription_id: string | null;
          paddle_updated_at: string | null;
          plan: Database["public"]["Enums"]["plan_name"];
          price_id: string | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          billing_interval?: string | null;
          cancel_at?: string | null;
          current_period_end?: string | null;
          paddle_customer_id?: string | null;
          paddle_subscription_id?: string | null;
          paddle_updated_at?: string | null;
          plan?: Database["public"]["Enums"]["plan_name"];
          price_id?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          billing_interval?: string | null;
          cancel_at?: string | null;
          current_period_end?: string | null;
          paddle_customer_id?: string | null;
          paddle_subscription_id?: string | null;
          paddle_updated_at?: string | null;
          plan?: Database["public"]["Enums"]["plan_name"];
          price_id?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      suggestions: {
        Row: {
          created_at: string;
          decided_at: string | null;
          evidence: string;
          id: string;
          kind: string;
          payload: NonNullable<Json>;
          source_id: string;
          status: string;
          target_project_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          evidence?: string;
          id?: string;
          kind: string;
          payload: NonNullable<Json>;
          source_id: string;
          status?: string;
          target_project_id?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          evidence?: string;
          id?: string;
          kind?: string;
          payload?: NonNullable<Json>;
          source_id?: string;
          status?: string;
          target_project_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "suggestions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "suggestions_workspace_id_source_id_fkey";
            columns: ["workspace_id", "source_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_sources";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "suggestions_workspace_id_target_project_id_fkey";
            columns: ["workspace_id", "target_project_id"];
            isOneToOne: false;
            referencedRelation: "portfolio_items";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      telegram_link_tokens: {
        Row: {
          created_at: string;
          expires_at: string;
          token_hash: string;
          used_at: string | null;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          token_hash: string;
          used_at?: string | null;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          token_hash?: string;
          used_at?: string | null;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "telegram_link_tokens_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      telegram_links: {
        Row: {
          chat_id: number;
          linked_at: string;
          telegram_user_id: number;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          chat_id: number;
          linked_at?: string;
          telegram_user_id: number;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          chat_id?: number;
          linked_at?: string;
          telegram_user_id?: number;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "telegram_links_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      telegram_messages: {
        Row: {
          application_id: string;
          chat_id: number;
          created_at: string;
          message_id: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          chat_id: number;
          created_at?: string;
          message_id: number;
          workspace_id: string;
        };
        Update: {
          application_id?: string;
          chat_id?: number;
          created_at?: string;
          message_id?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "telegram_messages_workspace_id_application_id_fkey";
            columns: ["workspace_id", "application_id"];
            isOneToOne: false;
            referencedRelation: "applications";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      usage_counters: {
        Row: {
          metric: Database["public"]["Enums"]["usage_metric"];
          period: string;
          used: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          metric: Database["public"]["Enums"]["usage_metric"];
          period: string;
          used?: number;
          workspace_id: string;
        };
        Update: {
          metric?: Database["public"]["Enums"]["usage_metric"];
          period?: string;
          used?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usage_counters_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      views: {
        Row: {
          first_at: string;
          last_at: string;
          seconds: number;
          share_link_id: string;
          visitor: string;
          visits: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          first_at?: string;
          last_at?: string;
          seconds?: number;
          share_link_id: string;
          visitor: string;
          visits?: number;
          workspace_id: string;
        };
        Update: {
          first_at?: string;
          last_at?: string;
          seconds?: number;
          share_link_id?: string;
          visitor?: string;
          visits?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "views_share_link_id_fkey";
            columns: ["share_link_id"];
            isOneToOne: false;
            referencedRelation: "share_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "views_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      voice_profiles: {
        Row: {
          built_at: string | null;
          error: string | null;
          model: string | null;
          profile: NonNullable<Json>;
          sample_count: number;
          status: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          built_at?: string | null;
          error?: string | null;
          model?: string | null;
          profile?: NonNullable<Json>;
          sample_count?: number;
          status?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          built_at?: string | null;
          error?: string | null;
          model?: string | null;
          profile?: NonNullable<Json>;
          sample_count?: number;
          status?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voice_profiles_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      voice_samples: {
        Row: {
          body: string;
          channel: string;
          created_at: string;
          id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          channel?: string;
          created_at?: string;
          id?: string;
          workspace_id: string;
        };
        Update: {
          body?: string;
          channel?: string;
          created_at?: string;
          id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voice_samples_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_flags: {
        Row: {
          enabled: boolean;
          flag: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          flag: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          enabled?: boolean;
          flag?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_flags_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_settings: {
        Row: {
          ai_direct_apply: boolean;
          connection_note_limit: number;
          created_at: string;
          default_tone: string;
          followup_days: number[];
          reminder_email: boolean;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          ai_direct_apply?: boolean;
          connection_note_limit?: number;
          created_at?: string;
          default_tone?: string;
          followup_days?: number[];
          reminder_email?: boolean;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          ai_direct_apply?: boolean;
          connection_note_limit?: number;
          created_at?: string;
          default_tone?: string;
          followup_days?: number[];
          reminder_email?: boolean;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          created_at: string;
          id: string;
          is_demo: boolean;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      account_deletion_plan: { Args: { p_user_id: string }; Returns: Json };
      add_deal_document: {
        Args: {
          p_application_id: string;
          p_content: Json;
          p_kind: Database["public"]["Enums"]["document_kind"];
        };
        Returns: string;
      };
      add_followup: { Args: { application_id: string; due: string }; Returns: string };
      apply_paddle_subscription: {
        Args: {
          p_cancel_at: string;
          p_customer_id: string;
          p_interval: string;
          p_period_end: string;
          p_price_id: string;
          p_status: string;
          p_subscription_id: string;
          p_updated_at: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      check_deletion_code: { Args: { p_code_hash: string }; Returns: string };
      client_accept_deal: {
        Args: {
          p_addons: string[];
          p_name: string;
          p_send_id: string;
          p_token_hash: string;
          p_visitor: string;
        };
        Returns: undefined;
      };
      client_add_comment: {
        Args: {
          p_author_name: string;
          p_body: string;
          p_doc_kind: Database["public"]["Enums"]["document_kind"];
          p_send_id: string;
          p_token_hash: string;
          p_visitor: string;
        };
        Returns: string;
      };
      client_request_sign_code: {
        Args: {
          p_code_hash: string;
          p_email: string;
          p_ip: unknown;
          p_send_id: string;
          p_token_hash: string;
        };
        Returns: undefined;
      };
      client_set_addons: {
        Args: { p_addons: string[]; p_send_id: string; p_token_hash: string };
        Returns: undefined;
      };
      client_sign_deal: {
        Args: {
          p_addons: string[];
          p_code_hash: string;
          p_consent: string;
          p_drawing: string;
          p_email: string;
          p_html: string;
          p_ip: unknown;
          p_method: string;
          p_name: string;
          p_send_id: string;
          p_token_hash: string;
          p_user_agent: string;
        };
        Returns: string;
      };
      create_job_capture: {
        Args: {
          inputs: Json;
          source: Database["public"]["Enums"]["job_source"];
          workspace_id: string;
        };
        Returns: string;
      };
      create_proof_link: {
        Args: {
          p_application_id: string;
          p_link_id: string;
          p_project_ids: string[];
          p_token_hash: string;
        };
        Returns: string;
      };
      create_telegram_link_token: { Args: { token_hash: string }; Returns: string };
      deal_signed_pdf: { Args: { p_token_hash: string }; Returns: string };
      deal_signed_record: { Args: { p_token_hash: string }; Returns: Json };
      deal_view: { Args: { p_token_hash: string }; Returns: Json };
      finish_account_deletion: {
        Args: { p_files: number; p_had_subscription: boolean; p_user_id: string };
        Returns: number;
      };
      finish_email_send: {
        Args: { p_error?: string; p_provider_id: string; p_send_id: string };
        Returns: undefined;
      };
      freelancer_sign_deal: {
        Args: {
          p_consent: string;
          p_drawing: string;
          p_html: string;
          p_ip: unknown;
          p_method: string;
          p_name: string;
          p_send_id: string;
          p_user_agent: string;
        };
        Returns: undefined;
      };
      list_my_sessions: {
        Args: Record<PropertyKey, never>;
        Returns: {
          aal: string;
          created_at: string;
          id: string;
          ip: string;
          is_current: boolean;
          refreshed_at: string;
          user_agent: string;
        }[];
      };
      mark_deposit_received: { Args: { p_received: boolean; p_send_id: string }; Returns: string };
      mark_followup_sent: { Args: { followup_id: string }; Returns: undefined };
      mark_notifications_read: { Args: { ids?: string[] }; Returns: number };
      match_projects: {
        Args: { max_results?: number; terms: string[]; workspace_id: string };
        Returns: {
          project_id: string;
          rank: number;
        }[];
      };
      move_followup: { Args: { due: string; followup_id: string }; Returns: undefined };
      my_rate_limit: { Args: { p_bucket: string }; Returns: boolean };
      my_signed_pdf: { Args: { p_send_id: string }; Returns: string };
      my_signed_record: { Args: { p_send_id: string }; Returns: Json };
      my_usage: { Args: { p_workspace_id: string }; Returns: Json };
      plan_catalog: { Args: Record<PropertyKey, never>; Returns: Json };
      proof_page: { Args: { p_token_hash: string }; Returns: Json };
      publish_deal: {
        Args: {
          p_application_id: string;
          p_data: Json;
          p_documents: Json;
          p_link_id: string;
          p_theme: Database["public"]["Enums"]["deal_theme"];
          p_token_hash: string;
        };
        Returns: Json;
      };
      rate_limit: { Args: { p_bucket: string; p_subject: string }; Returns: boolean };
      record_billing_event: {
        Args: { p_event_id: string; p_event_type: string; p_occurred_at: string };
        Returns: boolean;
      };
      record_deal_view: {
        Args: { p_seconds?: number; p_token_hash: string; p_visitor: string };
        Returns: undefined;
      };
      record_proof_view: {
        Args: { p_seconds?: number; p_token_hash: string; p_visitor: string };
        Returns: undefined;
      };
      redeem_telegram_link_token: {
        Args: { chat_id: number; telegram_user_id: number; token_hash: string };
        Returns: string;
      };
      request_data_export: { Args: { p_workspace_id: string }; Returns: string };
      request_deletion_code: { Args: { p_code_hash: string }; Returns: undefined };
      reset_demo_workspace: { Args: { p_user: string }; Returns: string };
      resolve_deal_comment: {
        Args: { p_comment_id: string; p_resolved: boolean };
        Returns: undefined;
      };
      restore_deal_pack_version: {
        Args: { p_base_version: number; p_version_id: string };
        Returns: number;
      };
      restore_document_version: {
        Args: { p_base_version: number; p_version_id: string };
        Returns: number;
      };
      retry_signed_pdf: { Args: { p_send_id: string }; Returns: undefined };
      revoke_my_session: { Args: { session_id: string }; Returns: boolean };
      revoke_share_link: { Args: { p_link_id: string }; Returns: undefined };
      save_ai_edit: {
        Args: {
          p_base_version: number;
          p_content: Json;
          p_document_id: string;
          p_label: string;
          p_subject: string;
        };
        Returns: number;
      };
      save_deal_pack: {
        Args: {
          p_base_version: number;
          p_data: Json;
          p_deal_pack_id: string;
          p_theme: Database["public"]["Enums"]["deal_theme"];
        };
        Returns: number;
      };
      save_document: {
        Args: { p_base_version: number; p_content: Json; p_document_id: string; p_subject: string };
        Returns: number;
      };
      set_application_stage: {
        Args: {
          application_id: string;
          lost_reason?: string;
          stage: Database["public"]["Enums"]["application_stage"];
        };
        Returns: undefined;
      };
      set_deal_link_expiry: {
        Args: { p_application_id: string; p_expires_at: string };
        Returns: undefined;
      };
      set_proof_projects: {
        Args: { p_link_id: string; p_project_ids: string[] };
        Returns: undefined;
      };
      share_link_is_demo: { Args: { p_token_hash: string }; Returns: boolean };
      skip_followup: { Args: { followup_id: string }; Returns: undefined };
      snooze_followup: { Args: { days?: number; followup_id: string }; Returns: string };
      start_deal_pack: {
        Args: { p_application_id: string; p_budget: Json; p_data: Json; p_timeline: Json };
        Returns: {
          application_id: string;
          client_id: string | null;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          theme: Database["public"]["Enums"]["deal_theme"];
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "deal_packs";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_email_send: {
        Args: {
          p_document_id: string;
          p_provider: string;
          p_subject: string;
          p_to: string;
          p_version: number;
        };
        Returns: string;
      };
      start_proposal: {
        Args: {
          p_application_id: string;
          p_content: Json;
          p_draft_version: number;
          p_subject: string;
        };
        Returns: {
          application_id: string;
          content: NonNullable<Json>;
          created_at: string;
          draft_version: number | null;
          id: string;
          kind: Database["public"]["Enums"]["document_kind"];
          subject: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "documents";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      use_quota: {
        Args: { p_metric: Database["public"]["Enums"]["usage_metric"]; p_workspace_id: string };
        Returns: boolean;
      };
    };
    Enums: {
      application_stage: "drafted" | "sent" | "viewed" | "replied" | "interview" | "won" | "lost";
      capture_status: "pending" | "reading" | "done" | "failed";
      deal_theme: "plain" | "studio" | "ledger" | "coast" | "slate" | "warm";
      deal_version_source: "start" | "autosave" | "restore";
      document_kind: "proposal" | "budget" | "timeline" | "contract";
      document_version_source: "draft" | "autosave" | "restore" | "ai_edit" | "template";
      draft_status: "pending" | "drafting" | "done" | "failed";
      fit_status: "pending" | "scoring" | "done" | "failed";
      fit_verdict: "apply" | "maybe" | "skip";
      followup_status: "scheduled" | "prompted" | "sent" | "snoozed" | "cancelled";
      job_source: "telegram" | "web_text" | "web_url" | "web_upload";
      member_role: "owner" | "admin" | "member";
      notification_kind:
        | "proof_viewed"
        | "followup_due"
        | "draft_ready"
        | "draft_failed"
        | "job_read"
        | "job_failed"
        | "deal_viewed"
        | "deal_commented"
        | "deal_addons"
        | "deal_accepted"
        | "deal_signed"
        | "deal_expired"
        | "export_ready";
      plan_name: "free" | "pro";
      proof_status: "draft" | "ready";
      share_scope: "view" | "comment" | "sign";
      signer_party: "client" | "freelancer";
      usage_metric: "draft" | "ai_edit" | "job_read" | "deal_share";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      application_stage: ["drafted", "sent", "viewed", "replied", "interview", "won", "lost"],
      capture_status: ["pending", "reading", "done", "failed"],
      deal_theme: ["plain", "studio", "ledger", "coast", "slate", "warm"],
      deal_version_source: ["start", "autosave", "restore"],
      document_kind: ["proposal", "budget", "timeline", "contract"],
      document_version_source: ["draft", "autosave", "restore", "ai_edit", "template"],
      draft_status: ["pending", "drafting", "done", "failed"],
      fit_status: ["pending", "scoring", "done", "failed"],
      fit_verdict: ["apply", "maybe", "skip"],
      followup_status: ["scheduled", "prompted", "sent", "snoozed", "cancelled"],
      job_source: ["telegram", "web_text", "web_url", "web_upload"],
      member_role: ["owner", "admin", "member"],
      notification_kind: [
        "proof_viewed",
        "followup_due",
        "draft_ready",
        "draft_failed",
        "job_read",
        "job_failed",
        "deal_viewed",
        "deal_commented",
        "deal_addons",
        "deal_accepted",
        "deal_signed",
        "deal_expired",
        "export_ready",
      ],
      plan_name: ["free", "pro"],
      proof_status: ["draft", "ready"],
      share_scope: ["view", "comment", "sign"],
      signer_party: ["client", "freelancer"],
      usage_metric: ["draft", "ai_edit", "job_read", "deal_share"],
    },
  },
} as const;
