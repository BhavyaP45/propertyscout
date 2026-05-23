export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          full_name: string | null;
          avatar_url: string | null;
          onboarding_complete: boolean;
          preference_tags: string[];
          raw_preference_text: string | null;
          processed_factors: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          onboarding_complete?: boolean;
          preference_tags?: string[];
          raw_preference_text?: string | null;
          processed_factors?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          onboarding_complete?: boolean;
          preference_tags?: string[];
          raw_preference_text?: string | null;
          processed_factors?: Json | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      waypoints: {
        Row: {
          id: string;
          user_id: string;
          label: string;
          address: string;
          lat: number;
          lng: number;
          place_type: "work" | "school" | "medical" | "family" | "other";
          priority: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          label: string;
          address: string;
          lat: number;
          lng: number;
          place_type: "work" | "school" | "medical" | "family" | "other";
          priority: number;
          created_at?: string;
        };
        Update: {
          label?: string;
          address?: string;
          lat?: number;
          lng?: number;
          place_type?: "work" | "school" | "medical" | "family" | "other";
          priority?: number;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      replace_waypoints: {
        Args: { new_waypoints: Json };
        Returns: {
          id: string;
          user_id: string;
          label: string;
          address: string;
          lat: number;
          lng: number;
          place_type: "work" | "school" | "medical" | "family" | "other";
          priority: number;
          created_at: string;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
