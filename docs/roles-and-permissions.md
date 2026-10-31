# Roles, what each can see, and what each can do

Checked on 2026-10-31 against the live company (Revora). Roles are stored per company in the database; this is what is stored today, which matches `src/core/tenancy/default-roles.ts`.

## Who holds which role today

| Person | Role |
|---|---|
| DJEMAI Baha | Owner (the CEO) |
| Oussama Chouki | Admin |
| Ammar | Staff |
| Samir saadi | Staff |

No manager and no dealer accounts exist yet.

## The five roles

| Role | In one line | Permissions |
|---|---|---|
| **Owner** | The CEO. Everything, in every module. | all (`*`) |
| **Admin** | Same powers as the owner. | all (`*`) |
| **Manager** | Runs sales operations: leads, customers, credit sales, products. No accounting, stock, HR or settings changes. | `crm.*`, `contacts.*`, `credit_sales.*`, products (read, write, delete), settings read |
| **Staff** | Works their own leads and customers. | leads (read, write, delete), customers (read, write), products (read), credit contracts (read), record payments |
| **Dealer** | A marketplace partner. Sees and edits only their own products. | products (read, write), orders (read). No CRM, no customers. |

Owner and admin are identical in what they can do. Only owner and admin can invite people, change roles or remove members, and only they see HR, accounting, stock, invoicing, purchases and the other back-office apps.

## What each role can do, by area

`yes` = full, `read` = view only, `-` = no access.

| Area | Owner | Admin | Manager | Staff | Dealer |
|---|---|---|---|---|---|
| CRM: view leads | all | all | all | own (see below) | - |
| CRM: create, edit, move, win or lose leads | yes | yes | yes | yes (own) | - |
| CRM: delete leads | yes | yes | yes | yes | - |
| CRM: **assign / distribute leads** | yes | yes | yes | **no** | - |
| CRM: create and edit teams, change the visibility rule | yes | yes | yes | **no** | - |
| Customers (contacts) | yes | yes | yes | read, write (no delete) | - |
| Credit sales: contracts | yes | yes | yes | read | - |
| Credit sales: record a payment | yes | yes | yes | yes | - |
| Products | yes | yes | yes | read | own products |
| Product approval (marketplace) | yes | yes | - | - | - |
| Sales orders / quotes | yes | yes | - | - | read |
| Invoicing, accounting, inventory, purchases, POS | yes | yes | - | - | - |
| HR: employees, leave, attendance | yes | yes | - | - | - |
| Team: invite, change role, remove | yes | yes | - | - | - |
| Settings, website, marketing, API keys | yes | yes | read settings | - | - |

## What each role can see in the CRM

The company has **"restrict lead visibility" switched on** (CRM, Teams page). With it on:

- **Owner, admin, manager**: every lead.
- **Staff**: only leads where they are the salesperson, leads they created, and leads of a team they lead. They do not see other people's leads, and they do not see unassigned leads that someone else imported.
- **Dealer**: no leads.

Consequence: the 68 imported leads were created by the owner and have no salesperson, so staff cannot see them until someone assigns them. Assigning is how leads reach staff.

## Assigning leads

- New permission `crm.leads.assign`: owner, admin and manager only. It is deliberately not part of `crm.lead.*`, so staff cannot move other people's leads around. The same permission guards the Teams page (create or edit teams, set a leader, switch the visibility rule, apply the Mourabaha template), because a staff member who could edit a team could make themselves its leader and see its leads.
- One lead: the **Assign** panel on the lead page. Bulk: **CRM, Assign leads** on the board, then tick leads on the list (or "all leads that match the filters").
- A person gets their own team on the lead. A team is shared across its members. Dealers are never offered as targets. Won and lost leads are skipped in bulk runs.
- After a lead is assigned to a staff member, they see it (they are now its salesperson); the person who assigned it keeps seeing it if they are owner, admin or manager.

## Buttons now match what the role can do

On a lead page, **New quote** needs `sales.order.write` and **Convert to credit contract** needs `credit_sales.contract.write`. They used to show for everyone and fail for staff and managers. They now only show to roles that hold the permission (today: owner and admin).

## Things worth a decision

1. **Managers cannot create quotes.** They have no `sales.*` permission, so on a lead they get neither "New quote" nor any sales screen. If managers should quote, grant `sales.order.read` and `sales.order.write`.
2. **Staff can delete leads** (`crm.lead.*` includes delete). Consider removing `crm.lead.delete` from staff.
3. **Owner and admin are identical.** If the CEO should be distinguishable (for example only the owner can delete the company or change billing), that needs new permissions.
4. **Employees are not logins.** Inviting someone creates a login; the HR panel on HR, Employees links them to an employee record.
6. **Leads can only go to people with a login.** Someone who exists only as an HR record cannot receive leads until they have an account.

## How this was checked

- Every place that reads leads goes through the visibility rule: the list, the board, a single lead, its chatter, the dashboard counts, the daily summary, the export and the lead count on a customer page (that last one was not scoped and now is).
- `scripts/view-as.ts` builds each person's real context (role, permissions, visibility rule) and reads through the normal services, read-only. On 2026-10-31 owner and admin saw all 70 leads in the list, the board and the dashboard; both staff saw 0, because nothing is assigned to them yet.
