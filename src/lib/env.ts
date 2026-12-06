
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

const stripeEnvSchema = z.object({
  STRIPE_SECRET_KEY: z.string().startsWith("sk_test_"),
  STRIPE_PRO_PRICE_ID: z.string().startsWith("price_"),
  STRIPE_BUSINESS_PRICE_ID: z.string().startsWith("price_"),
  APP_URL: z.url(),
});

const stripeWebhookEnvSchema = z.object({
  STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_"),
});

export function getStripeEnv() {
  return stripeEnvSchema.parse({
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_PRO_PRICE_ID: process.env.STRIPE_PRO_PRICE_ID,
    STRIPE_BUSINESS_PRICE_ID: process.env.STRIPE_BUSINESS_PRICE_ID,
    APP_URL: process.env.APP_URL,
  });
}

export function getStripeWebhookEnv() {
  return stripeWebhookEnvSchema.parse({
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  });
}