import { defineCollection, z } from 'astro:content';
import { glob, file } from 'astro/loaders';

const status = z.enum(['live', 'dev', 'experimental', 'planned']);

const epoch = z.union([
  z.string().regex(/^\d{4}$/, 'epoch must be YYYY'),
  z.string().regex(/^\d{4}-\d{2}$/, 'epoch must be YYYY-MM'),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'epoch must be YYYY-MM-DD'),
  z.literal('unrecorded'),
]);

const precision = z.enum(['recorded', 'inferred', 'predicted']);

const TECHNOLOGY_CATEGORIES = [
  'languages',
  'frameworks',
  'frontend',
  'backend',
  'mobile',
  'database',
  'runtime',
  'infrastructure',
  'engine',
  'supporting',
] as const;

const technologyEntry = z.object({
  name: z.string().min(1),
  note: z.string().min(1).nullable().default(null),
});

const technology = z
  .record(z.enum(TECHNOLOGY_CATEGORIES), z.array(technologyEntry).min(1).optional())
  .refine((t) => Object.values(t).some((v) => Array.isArray(v) && v.length > 0), {
    message: 'a record must declare at least one technology category',
  })
  .refine(
    (t) => {
      const names = Object.values(t)
        .flatMap((v) => (Array.isArray(v) ? v.map((e) => e.name.trim().toLowerCase()) : []));
      return new Set(names).size === names.length;
    },
    { message: 'the same technology is assigned to more than one category' }
  );

const records = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/records' }),
  schema: z
    .object({
      order: z.number().int().positive(),
      numeral: z.string().regex(/^[IVX]+$/, 'numeral must be Roman'),
      name: z.string().min(1),
      category: z.string().min(1),
      status,
      statusNote: z.string().min(1),
      epoch,

      thesis: z.string().min(20),
      overview: z.array(z.string().min(60)).min(1),

      role: z.string().min(1),
      technology,

      availability: z.object({
        build: z.string().min(5),
        access: z.string().min(5),
        limitations: z.string().nullable().default(null),
      }),

      challenge: z.string().min(20),

      decisions: z
        .array(
          z.object({
            decision: z.string().min(20),
            why: z.string().min(15).nullable().default(null),
            cost: z.string().min(15).nullable().default(null),
          })
        )
        .min(1),

      facts: z.array(z.tuple([z.string(), z.string()])).min(1),
      links: z
        .array(z.object({ label: z.string(), href: z.string().url() }))
        .default([]),
      linkNote: z.string().nullable().default(null),

      // Services used to live in their own collection with their own star ring.
      // They are folded in here instead: each record now carries the thing it
      // runs, so one star can open a project and the entry for it at once. The
      // fields stay nullable because a project need not expose a hostname, and
      // `access` is the load-bearing fact a reader would otherwise only learn
      // by trying the URL.
      host: z.string().nullable().default(null),
      access: z.enum(['public', 'sso', 'internal']).nullable().default(null),
      licence: z.string().nullable().default(null),
      invite: z.string().url().nullable().default(null),
      serviceNote: z.string().nullable().default(null),

      evidence: z
        .object({
          kind: z.enum(['screenshot', 'diagram', 'emblem', 'none']),
          src: z.string().startsWith('/assets/').nullable().default(null),
          width: z.number().int().positive().nullable().default(null),
          height: z.number().int().positive().nullable().default(null),
          alt: z.string().min(10),
          caption: z.string().min(20),
          relevance: z.string().min(20),
        })
        .refine(
          (e) =>
            e.kind === 'none'
              ? e.src === null && e.width === null && e.height === null
              : typeof e.src === 'string' && typeof e.width === 'number' && typeof e.height === 'number',
          {
            message:
              'evidence kind "none" requires src/width/height to be null; every other kind requires a real path and its true pixel size',
            path: ['src'],
          }
        ),
    })
    .refine((r) => !r.overview.includes(r.thesis), {
      message:
        'overview must not repeat the thesis — it is the case file opening, not a second copy of the catalogue line',
      path: ['overview'],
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
    endPrecision: precision.nullable().default(null),
    body: z.string().min(20),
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
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      utcOffset: z.string().regex(/^[+-]\d{2}:\d{2}$/),
      email: z.string().email(),
      github: z.string().url(),
      available: z.boolean(),
      availabilityNote: z.string(),
      // A date makes the availability claim falsifiable: "available for work"
      // has a shelf life, "as of 2026-12" is a fact a reader can judge.
      availableSince: z.string().regex(/^\d{4}-\d{2}$/),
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

// Services are not projects. A project has a thesis, a challenge and decisions;
// a service has a hostname, a port and an access policy. Forcing them into the
// `records` schema would mean inventing a narrative for every container, so this
// is deliberately a thinner shape. `access` is the load-bearing field: it is the
// one fact a visitor could otherwise only learn by trying the URL.
const services = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/services' }),
  schema: z.object({
    order: z.number().int().positive(),
    name: z.string().min(1),
    purpose: z.string().min(20),
    host: z.string().nullable().default(null),
    access: z.enum(['public', 'sso', 'internal']),
    licence: z.string().min(2),
    note: z.string().nullable().default(null),
    // A bot has no host to open: the only addressable thing is its install URL.
    // Kept separate from `host` so "no public host" stays truthful.
    invite: z.string().url().nullable().default(null),
  }),
});

export const collections = { records, journey, skills, profile, limits, relations, branches, certificates, services };
