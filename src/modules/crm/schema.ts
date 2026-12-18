import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companies, dealers } from '@/core/db/schema/tenancy';

// Common columns (DATA_MODEL.md 0.1). Tenant tables add company_id (0.2).
const commonColumns = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // references users.id (FK added by integrator)
  createdBy: uuid('created_by'),
});

// Pipelines (DATA_MODEL.md 5.1). Tenant table.
export const pipelines = pgTable(
  'pipelines',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    active: boolean('active').notNull().default(true),
    // optional team restriction (guess in DATA_MODEL.md)
    // references users.id[] (FK added by integrator)
    teamUserIds: uuid('team_user_ids').array(),
  },
  (t) => [
    index('pipelines_company_id_active_idx').on(t.companyId, t.active),
    uniqueIndex('pipelines_company_id_name_key').on(t.companyId, t.name),
    uniqueIndex('pipelines_company_id_default_key')
      .on(t.companyId)
      .where(sql`${t.isDefault}`),
  ],
);

// Stages (DATA_MODEL.md 5.2). Tenant table. Ordered columns of a pipeline.
export const stages = pgTable(
  'stages',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    pipelineId: uuid('pipeline_id')
      .notNull()
      .references(() => pipelines.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    // order within the pipeline
    position: integer('position').notNull(),
    // 0 to 100. Default for new leads in this stage
    probability: integer('probability').notNull(),
    // a won stage closes the lead as won
    isWon: boolean('is_won').notNull().default(false),
    // collapsed in kanban
    fold: boolean('fold').notNull().default(false),
    // shown as a hint on the kanban column and the lead form
    requirements: text('requirements'),
  },
  (t) => [
    index('stages_company_id_pipeline_id_position_idx').on(t.companyId, t.pipelineId, t.position),
    uniqueIndex('stages_pipeline_id_position_key').on(t.pipelineId, t.position),
    uniqueIndex('stages_pipeline_id_name_key').on(t.pipelineId, t.name),
    // at most one won stage per pipeline (guess in DATA_MODEL.md)
    uniqueIndex('stages_pipeline_id_is_won_key')
      .on(t.pipelineId)
      .where(sql`${t.isWon}`),
    check('stages_probability_check', sql`${t.probability} between 0 and 100`),
  ],
);

// Lost reasons (DATA_MODEL.md 5.3). Tenant table.
export const lostReasons = pgTable(
  'lost_reasons',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    active: boolean('active').notNull().default(true),
  },
  (t) => [
    index('lost_reasons_company_id_active_idx').on(t.companyId, t.active),
    uniqueIndex('lost_reasons_company_id_name_key').on(t.companyId, t.name),
  ],
);

// CRM settings (one row per company, created on first save). Tenant table.
// restrict_lead_visibility: when false, every user with crm.lead.read sees all leads.
export const crmSettings = pgTable(
  'crm_settings',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    restrictLeadVisibility: boolean('restrict_lead_visibility').notNull().default(false),
  },
  (t) => [uniqueIndex('crm_settings_company_id_key').on(t.companyId)],
);

// Sales teams. Tenant table. A leader sees every lead of the team.
export const salesTeams = pgTable(
  'sales_teams',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    // FK → users.id (added by integrator). Null when the team has no leader
    leaderId: uuid('leader_id'),
  },
  (t) => [
    index('sales_teams_company_id_idx').on(t.companyId),
    uniqueIndex('sales_teams_company_id_name_key').on(t.companyId, t.name),
  ],
);

// Sales team members. Tenant table. A user belongs to at most one team per company.
export const salesTeamMembers = pgTable(
  'sales_team_members',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    teamId: uuid('team_id')
      .notNull()
      .references(() => salesTeams.id, { onDelete: 'cascade' }),
    // FK → users.id (added by integrator)
    userId: uuid('user_id').notNull(),
  },
  (t) => [
    index('sales_team_members_company_id_team_id_idx').on(t.companyId, t.teamId),
    uniqueIndex('sales_team_members_company_id_user_id_key').on(t.companyId, t.userId),
  ],
);

// Leads and opportunities (DATA_MODEL.md 5.4). Tenant table.
// One table for leads and opportunities (type field), as in Odoo's crm.lead.
export const leads = pgTable(
  'leads',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    // from sequences code `lead`. Optional, set on save
    reference: text('reference'),
    // `lead` or `opportunity`. Set to `opportunity` when moved past the first stage (guess)
    type: text('type').notNull().default('lead'),
    // short title, for example "Achat frigo, Oran"
    name: text('name').notNull(),
    // FK → partners.id (added by integrator). Null until identified
    partnerId: uuid('partner_id'),
    // used when partner_id is null
    contactName: text('contact_name'),
    // E.164
    phone: text('phone'),
    email: text('email'),
    wilayaCode: text('wilaya_code'),
    // walk_in, phone, facebook, instagram, whatsapp, referral, other, website
    source: text('source'),
    pipelineId: uuid('pipeline_id')
      .notNull()
      .references(() => pipelines.id),
    // same pipeline as pipeline_id, checked in service
    stageId: uuid('stage_id')
      .notNull()
      .references(() => stages.id),
    status: text('status').notNull().default('open'),
    // starts from stage, can be edited
    probability: integer('probability').notNull(),
    expectedRevenueCents: bigint('expected_revenue_cents', { mode: 'bigint' }),
    expectedCloseDate: date('expected_close_date'),
    // FK → users.id (added by integrator)
    salespersonId: uuid('salesperson_id'),
    // 0 normal, 1 high
    priority: smallint('priority').notNull().default(0),
    lostReasonId: uuid('lost_reason_id').references(() => lostReasons.id),
    lostAt: timestamp('lost_at', { withTimezone: true }),
    wonAt: timestamp('won_at', { withTimezone: true }),
    // FK → contracts.id (added by integrator). Set on conversion
    convertedContractId: uuid('converted_contract_id'),
    // FK → quotes.id is added by the P4 migration, together with its
    // "at most one converted_* set" check.
    // converted_quote_id uuid
    // Archived leads are active = false
    active: boolean('active').notNull().default(true),
    // when the lead entered its current stage. Set on create and on every stage change
    stageEnteredAt: timestamp('stage_entered_at', { withTimezone: true }).notNull().defaultNow(),
    // number of contact attempts logged on the lead
    attemptCount: integer('attempt_count').notNull().default(0),
    // how the lead came in: phone, whatsapp, showroom, web, referral, other
    channel: text('channel'),
    // denormalized pointer for kanban, optional (guess in DATA_MODEL.md)
    // FK → activities.id (added by integrator)
    nextActivityId: uuid('next_activity_id'),
    // sales team of the lead. Defaults to the team of the salesperson at save time
    teamId: uuid('team_id').references(() => salesTeams.id, { onDelete: 'set null' }),
    // Dealer the lead is attributed to. Null = Revora's own. Nothing sets it yet (Phase 3).
    dealerId: uuid('dealer_id'),
  },
  (t) => [
    foreignKey({
      name: 'leads_company_id_dealer_id_dealers_fk',
      columns: [t.companyId, t.dealerId],
      foreignColumns: [dealers.companyId, dealers.id],
    }),
    index('leads_company_id_dealer_id_idx').on(t.companyId, t.dealerId),
    index('leads_company_id_pipeline_id_stage_id_idx').on(t.companyId, t.pipelineId, t.stageId),
    index('leads_company_id_status_idx').on(t.companyId, t.status),
    index('leads_company_id_salesperson_id_status_idx').on(
      t.companyId,
      t.salespersonId,
      t.status,
    ),
    index('leads_company_id_partner_id_idx').on(t.companyId, t.partnerId),
    index('leads_company_id_team_id_idx').on(t.companyId, t.teamId),
    index('leads_company_id_phone_idx').on(t.companyId, t.phone),
    uniqueIndex('leads_company_id_reference_key')
      .on(t.companyId, t.reference)
      .where(sql`${t.reference} is not null`),
    check('leads_type_check', sql`${t.type} in ('lead', 'opportunity')`),
    check('leads_status_check', sql`${t.status} in ('open', 'won', 'lost')`),
    check(
      'leads_source_check',
      sql`${t.source} is null or ${t.source} in ('walk_in', 'phone', 'facebook', 'instagram', 'whatsapp', 'referral', 'other', 'website')`,
    ),
    check('leads_probability_check', sql`${t.probability} between 0 and 100`),
    check(
      'leads_expected_revenue_check',
      sql`${t.expectedRevenueCents} is null or ${t.expectedRevenueCents} >= 0`,
    ),
    check('leads_priority_check', sql`${t.priority} in (0, 1)`),
    check(
      'leads_lost_check',
      sql`${t.status} <> 'lost' or (${t.lostReasonId} is not null and ${t.lostAt} is not null)`,
    ),
    check('leads_won_check', sql`${t.status} <> 'won' or ${t.wonAt} is not null`),
    check('leads_attempt_count_check', sql`${t.attemptCount} >= 0`),
    check(
      'leads_channel_check',
      sql`${t.channel} is null or ${t.channel} in ('phone', 'whatsapp', 'showroom', 'web', 'referral', 'other')`,
    ),
  ],
);

// Tags (DATA_MODEL.md 5.5). Tenant table. Free labels, reusable across records.
export const tags = pgTable(
  'tags',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    // hex, #RRGGBB
    color: text('color'),
  },
  (t) => [
    index('tags_company_id_idx').on(t.companyId),
    uniqueIndex('tags_company_id_name_key').on(t.companyId, t.name),
    check(
      'tags_color_check',
      sql`${t.color} is null or ${t.color} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
  ],
);

// Tag links (DATA_MODEL.md 5.6). Tenant table. Join table for tags on any record.
export const tagLinks = pgTable(
  'tag_links',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    // for example crm.lead
    entity: text('entity').notNull(),
    // polymorphic, no database FK (checked in service)
    recordId: uuid('record_id').notNull(),
  },
  (t) => [
    index('tag_links_company_id_entity_record_id_idx').on(t.companyId, t.entity, t.recordId),
    index('tag_links_company_id_tag_id_idx').on(t.companyId, t.tagId),
    uniqueIndex('tag_links_tag_id_entity_record_id_key').on(t.tagId, t.entity, t.recordId),
  ],
);

export type Pipeline = typeof pipelines.$inferSelect;
export type NewPipeline = typeof pipelines.$inferInsert;
export type Stage = typeof stages.$inferSelect;
export type NewStage = typeof stages.$inferInsert;
export type LostReason = typeof lostReasons.$inferSelect;
export type NewLostReason = typeof lostReasons.$inferInsert;
export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type CrmSettings = typeof crmSettings.$inferSelect;
export type SalesTeam = typeof salesTeams.$inferSelect;
export type NewSalesTeam = typeof salesTeams.$inferInsert;
export type SalesTeamMember = typeof salesTeamMembers.$inferSelect;
export type NewSalesTeamMember = typeof salesTeamMembers.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type TagLink = typeof tagLinks.$inferSelect;
export type NewTagLink = typeof tagLinks.$inferInsert;

// The lead steps, in kanban order. Seed data for the default pipeline and the Mourabaha template, not a table.
// Livré is the only won stage. Exits (pas intéressé, non qualifié) are leads.status = lost with a lost reason.
export const LEAD_STAGES = [
  { key: 'new', position: 0, probability: 10, isWon: false, names: { fr: 'Nouveau lead', ar: 'عميل محتمل جديد', en: 'New lead' }, requirements: 'Premier contact à faire. Renseigner le canal.' },
  { key: 'no_answer', position: 1, probability: 5, isWon: false, names: { fr: 'Ne répond pas', ar: 'لا يرد', en: 'No answer' }, requirements: 'Compter les tentatives. Séquence NR. Ne pas clore sans motif.' },
  { key: 'unreachable', position: 2, probability: 5, isWon: false, names: { fr: 'Injoignable', ar: 'تعذر الاتصال', en: 'Unreachable' }, requirements: 'Noter le type d\'impossibilité (numéro coupé, hors zone, etc.).' },
  { key: 'info_request', position: 3, probability: 20, isWon: false, names: { fr: 'Demande d\'information', ar: 'طلب معلومات', en: 'Information request' }, requirements: 'Rappel téléphonique requis (J+2, J+5, J+10). Requalifier ensuite.' },
  { key: 'qualified', position: 4, probability: 30, isWon: false, names: { fr: 'Qualifié', ar: 'مؤهل', en: 'Qualified' }, requirements: 'Profil, zone, produit et conditions vérifiés. Prochaine action planifiée.' },
  { key: 'interested', position: 5, probability: 50, isWon: false, names: { fr: 'Intéressé', ar: 'مهتم', en: 'Interested' }, requirements: 'Suivi WhatsApp et choix produit. Arrêter la séquence précédente.' },
  { key: 'file_preparing', position: 6, probability: 60, isWon: false, names: { fr: 'Préparation du dossier', ar: 'تحضير الملف', en: 'Preparing the file' }, requirements: 'Collecter les documents et les produits choisis. Relancer le client jusqu\'au dossier complet.' },
  { key: 'file_sent', position: 7, probability: 75, isWon: false, names: { fr: 'Dossier envoyé au back-office', ar: 'تم إرسال الملف إلى المكتب الخلفي', en: 'File sent to back-office' }, requirements: 'Transmission formelle au back-office effectuée. Suivre la décision.' },
  { key: 'approved', position: 8, probability: 90, isWon: false, names: { fr: 'Accordé', ar: 'تمت الموافقة', en: 'Approved' }, requirements: 'Financement accordé. Planifier la livraison avec le client.' },
  { key: 'delivered', position: 9, probability: 100, isWon: true, names: { fr: 'Livré', ar: 'تم التسليم', en: 'Delivered' }, requirements: 'Produits livrés au client. Le lead est gagné.' },
] as const;

export type LeadStageKey = (typeof LEAD_STAGES)[number]['key'];

// Default pipeline seed (DATA_MODEL.md 5.2). Lost is a leads.status, not a stage. Used by the tenant bootstrap, not a table.
export const DEFAULT_PIPELINE = {
  name: 'Sales',
  isDefault: true,
  stages: LEAD_STAGES,
} as const;

// Stage names of the earlier default pipeline. Companies created before the 10 lead steps still have them stored,
// so they stay translatable.
export const LEGACY_DEFAULT_STAGE_NAMES = [
  { fr: 'Nouveau', ar: 'جديد', en: 'New' },
  { fr: 'Proposition', ar: 'عرض', en: 'Proposal' },
  { fr: 'Gagné', ar: 'مربوح', en: 'Won' },
] as const;

// Lead items. Tenant table. The products a lead is about: free-text name, quantity and unit price.
// product_id is set when the line was picked from the catalog; no database FK (cross-module, checked in service).
export const leadItems = pgTable(
  'lead_items',
  {
    ...commonColumns(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    productId: uuid('product_id'),
    name: text('name').notNull(),
    quantity: integer('quantity').notNull().default(1),
    // centimes, per unit
    unitPriceCents: bigint('unit_price_cents', { mode: 'bigint' }).notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [
    index('lead_items_company_id_lead_id_idx').on(t.companyId, t.leadId),
    check('lead_items_quantity_check', sql`${t.quantity} between 1 and 100000`),
    check('lead_items_unit_price_check', sql`${t.unitPriceCents} >= 0`),
  ],
);
