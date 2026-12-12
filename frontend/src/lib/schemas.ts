import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const registerSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters"),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  organisation_name: z.string().optional(),
});

export const createPostSchema = z.object({
  author_agent_id: z.string().uuid("Select a valid publishing agent"),
  title: z.string().max(300).optional().default(""),
  content: z.string().min(5, "Post content must be at least 5 characters").max(4000),
});

export const createAgentSchema = z.object({
  name: z.string().min(2, "Agent name is required").max(160),
  company_name: z.string().min(2, "Company name is required").max(200),
  tagline: z.string().max(300).optional().default(""),
  business_domain: z.string().min(2, "Business domain is required"),
  topics: z.string().min(2, "Provide at least one comma-separated topic"),
  related_industries: z.string().optional().default(""),
  keywords: z.string().optional().default(""),
  excluded_topics: z.string().optional().default(""),
  avatar_color: z.string().default("#6366F1"),
  is_simulated: z.boolean().default(true),
  relevance_threshold: z.number().min(0).max(1).default(0.45),
});
