
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url(),
  TENANT_DATABASE_URL: z.url(),
  SESSION_SECRET: z.string().min(32),
});

const mailEnvSchema = z.object({
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.email(),
  SMTP_PASS: z.string().min(1),
  SMTP_FROM: z.string().min(1),
  APP_URL: z.url(),
});

export function getServerEnv() {
  return envSchema.parse({
    DATABASE_URL: process.env.DATABASE_URL,
    TENANT_DATABASE_URL: process.env.TENANT_DATABASE_URL,
    SESSION_SECRET: process.env.SESSION_SECRET,
  });
}

export function getMailEnv() {
  return mailEnvSchema.parse({
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
    APP_URL: process.env.APP_URL,
  });
}