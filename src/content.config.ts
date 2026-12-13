import { defineCollection, z } from 'astro:content';
import { glob, file } from 'astro/loaders';

/**
 * CRONOUS content schemas.
 *
 * Rule: a fact that cannot be verified is declared as `unrecorded`, never
 * omitted and never guessed. Omitting a field is a build error; declaring it
 * unknown is a design decision the interface can render honestly.
 *
 *   live         running in production, reachable now
 *   dev          actively being built
 *   experimental a concept or prototype, not a product
 *   planned      designed, not started
 */
const status = z.enum(['live', 'dev', 'experimental', 'planned']);

/**
 * An epoch is a precision-bearing date string. The precision is carried by the
 * string itself, so a year-only claim can never be mistaken for a day-exact one.
 *   '2026'          year only
 *   '2026-03'       month
 *   '2026-03-18'    day
 *   'unrecorded'    not established — rendered as such, never hidden
 */
const epoch = z.union([
  z.string().regex(/^\d{4}$/, 'epoch must be YYYY'),
  z.string().regex(/^\d{4}-\d{2}$/, 'epoch must be YYYY-MM'),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'epoch must be YYYY-MM-DD'),
  z.literal('unrecorded'),
]);

/** How much trust a date deserves. Rendered with a trailing ≈ when inferred. */
const precision = z.enum(['recorded', 'inferred', 'predicted']);

const records = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/records' }),
  schema: z.object({
    order: z.number().int().positive(),
    numeral: z.string().regex(/^[IVX]+$/, 'numeral must be Roman'),
    name: z.string().min(1),
    category: z.string().min(1),
    status,
    statusNote: z.string().min(1),
    epoch,
    thesis: z.string().min(20),
    role: z.string().min(1),
    stack: z.array(z.string()).min(1),
    challenge: z.string().min(20),
    decisions: z.array(z.string()).min(1),
    facts: z.array(z.tuple([z.string(), z.string()])).min(1),
    links: z
      .array(z.object({ label: z.string(), href: z.string().url() }))
      .default([]),
    linkNote: z.string().nullable().default(null),
    plate: z.string().startsWith('/assets/'),
    plateAlt: z.string().min(10),
    plateKind: z.enum(['screenshot', 'plate']),
  }),
});

const journey = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/journey' }),
  schema: z.object({
    order: z.number().int().positive(),
    title: z.string().min(1),
    kind: z.enum(['education', 'systems', 'project']),
    startDate: epoch,
    endDate: z.union([epoch, z.literal('ongoing')]),
    precision,
    /** Precision of the END date alone; an inferred start may have a predicted end. */
    endPrecision: precision.nullable().default(null),
    body: z.string().min(20),
    /** Shown when a date is inferred or measured differently from an old claim. */
    note: z.string().nullable().default(null),
  }),
});

const skills = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/skills' }),
  schema: z.object({
    order: z.number().int().positive(),
    group: z.string().min(1),
    note: z.string().min(1),
    items: z
      .array(
        z.object({
          name: z.string().min(1),
          /** daily = paid work · used = shipped once · learning = coursework only */
          depth: z.enum(['daily', 'used', 'learning']),
          evidence: z.string().min(1),
        })
      )
      .min(1),
  }),
});

const profile = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/profile' }),
  schema: z.object({
    id: z.literal('identity'),
    identity: z.object({
      name: z.string(),
      short: z.string(),
      alias: z.string(),
      system: z.string(),
      tagline: z.string(),
      location: z.string(),
      timezone: z.string(),
      /** Latitude/longitude are not decoration: the hero instrument is cut for them. */
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      utcOffset: z.string().regex(/^[+-]\d{2}:\d{2}$/),
      email: z.string().email(),
      github: z.string().url(),
      available: z.boolean(),
      availabilityNote: z.string(),
    }),
    education: z.object({
      institution: z.string(),
      institutionShort: z.string(),
      programme: z.string(),
      degree: z.string(),
      appliedDegree: z.boolean(),
      note: z.string(),
    }),
    roles: z.array(z.string()).min(1),
  }),
});

const limits = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/limits' }),
  schema: z.object({
    id: z.literal('limits'),
    items: z.array(z.string().min(10)).min(1),
  }),
});

/**
 * Relations: the dependency table. Every row must be checkable against the
 * running host — this collection has no room for a decorative edge.
 */
const relations = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/relations' }),
  schema: z.object({
    order: z.number().int().positive(),
    from: z.string().min(1),
    relation: z.enum([
      'is hosted on',
      'is served by',
      'is built on',
      'shares a stack with',
      'is planned for',
    ]),
    to: z.string().min(1),
    evidence: z.string().min(20),
    precision: z.enum(['recorded', 'planned']).default('recorded'),
  }),
});

/**
 * Branches: threads that ran alongside the spine. A pruned branch MUST carry a
 * closureNote — a line that simply stops is a claim the page cannot support.
 */
const branches = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/branches' }),
  schema: z
    .object({
      order: z.number().int().positive(),
      title: z.string().min(1),
      startDate: epoch,
      endDate: z.union([epoch, z.literal('ongoing')]),
      precision,
      endPrecision: precision.nullable().default(null),
      lane: z.number().int().min(-2).max(2),
      status: z.enum(['running', 'pruned']),
      body: z.string().min(20),
      closureNote: z.string().min(10).nullable().default(null),
    })
    .refine((b) => b.status !== 'pruned' || (b.closureNote && b.closureNote.length >= 10), {
      message: 'a pruned branch must carry a closureNote — a line that just stops is a claim the page cannot support',
      path: ['closureNote'],
    }),
});

/**
 * Certificates. The rule is stated on the page and enforced here: a certificate
 * is listed only if the issuer's verification URL opens for a stranger. So a
 * non-template row without a verifyUrl fails the build. Template rows render as
 * unfilled placeholders rather than invented credentials.
 */
const certificates = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/certificates' }),
  schema: z
    .object({
      order: z.number().int().positive(),
      title: z.string().min(1).nullable(),
      issuer: z.string().min(1).nullable(),
      epoch,
      verifyUrl: z.string().url().nullable(),
      template: z.boolean().default(false),
    })
    .refine((c) => c.template || (c.title && c.issuer && c.verifyUrl), {
      message:
        'a certificate is listed only if a stranger can open the issuer verification URL — provide title, issuer and verifyUrl, or mark the row as a template',
      path: ['verifyUrl'],
    })
    .refine((c) => !c.template || c.verifyUrl === null, {
      message: 'a template row must not carry a verifyUrl: it would look verified while being empty',
      path: ['verifyUrl'],
    }),
});

export const collections = { records, journey, skills, profile, limits, relations, branches, certificates };
