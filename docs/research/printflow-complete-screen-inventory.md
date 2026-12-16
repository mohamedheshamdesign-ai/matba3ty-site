# PrintFlow screen inventory

On 15 December 2026 we opened the [public demo](https://printflow.oneclick.work/demo/index.php) in a dedicated, regular Chrome profile. Its header calls it OneClick Print. Its own clock showed 10 December. The persistent footer describes fictional records and temporary edits. We followed the displayed links, opened every dashboard module, and captured 138 PNGs in `.data/printflow-reference/`. Repeated views and unsuccessful dialog attempts are included in that count. A PNG is a state, not necessarily a separate screen. The matching `-0.json` files contain visible text, button labels, titles, placeholders and dropdown choices. These stay local. No external order, transfer, posting, permission change, file submission, print job or message was made.

## Navigation and global controls

`entry.png`, `phone.png`, `palette.png`, `arrange.png`. RTL grid, day/night control, account greeting, logout, date and reorder link. Reorder has save and preview actions. Ctrl+K opens the page switcher. Modules include a return link and often a local tab strip. No persistent desktop sidebar appeared on the dashboard. Four linked summaries showed daily sales with invoice count, customer collections, treasury balance and jobs with late count. The first two opened report views, treasury opened its ledger and work opened filtered tracking. See `sales`, `collections`, `cash`, `active`. The footer links to the vendor and purchase inquiry were excluded.

## Fifteen module destinations

The names in the last column are local PNG stems. Fields below describe visible controls. Only explicit UI requirements are treated as required. Persistence, server-side validation and role enforcement in the reference remain unknown.

| Screen | Visible data, filters, secondary actions and connections | Evidence |
|---|---|---|
| New work order and invoice | Customer dropdown, new or walk-in customer, required walk-in phone, optional name, invoice reference and operation date. Method-specific editors below. Add, clear, edit or remove a line. Fixed or percentage discount, optional tax, grand total, collection amount and account, extra payment, paid and outstanding. Save, save and print, save and print quotation, invoice instructions. | `invoices`, `invoices-4`, `one-line`, `mixed`, `discount`, `installments` |
| Work tracking | Search order, customer or phone, stage, employee, overdue only, show and clear. Expand order for overall stage, owner, due date, edit, delete, workshop copy, invoice, contact, instructions and line-level stage, employee, note. Stage setup and employees tabs include staff-to-user linking and add employee. | `board`, `board-phone`, `active`, `late-only`, `expanded`, `board-4`, `board-5`, `worker-ticket`, `invoice-view` |
| Quotations | New quotation, current and converted totals, number/name/phone/item search and status dropdown. Rows include date, customer, phone, items, discount, total, validity, status, print, edit, convert and delete. The demo explains conversion via a subsequent save. | `quotes`, `quotes-1`, `quotes-6-popup`, `quotes-7`, `quotes-8` |
| Treasury | Account cards for two cashboxes, wallet, instant payment and bank. Movements, dates, filter, pagination, daily close, deposit, withdrawal, transfer and recent closures. Dialogs separate amount, funding account and destination where relevant. | `treasury`, `treasury-3` through `-7`, `treasury-12` |
| Customers | Categories, add, name/phone/invoice search, sortable balance, profile, edit, delete. Profile has contact, cumulative position, date range, reset, period invoices, receipts and tax. New work, statement print, collection, invoice print/edit/delete and payment links. | `customers`, `customers-3`, `-4`, `-10`, `-11`, `collection-form`, `statement` |
| Suppliers | Add, search by name or phone, balance, edit and deletion availability. Purchase invoice entry and purchases list with dates, supplier, settlement state, reset, totals and remaining amounts. | `suppliers`, `suppliers-3`, `-4`, `-5`, `-10` |
| Expenses | Expense categories, new expense, date range, category, search, row details, edit/delete. Entry connects a category and amount to payment source and date. | `expenses`, `expenses-3`, `-4`, `-11` |
| Outsourced costs | Date, customer, supplier and supplier-link filters. Job entry sends incomplete outsourced costs here according to its help. No supplier liability was tested. | `outsourced`, `invoices-16` |
| Services and products | Direct-sale products, sections, search, add, adjust, movement history, edit, remove from sale and delete. Offset paper and other materials, digital paper tiers, ready services and products, outdoor stock/quick sale/products, screen products, laser sheets, carton rolls and materials, outsourced items and bulk supplier controls. | `products-tab`, `services`, `services-5` through `-11`, `stock-*` |
| Fixed assets and equipment | Asset register and new asset entry. No asset mutation or depreciation behavior verified. | `assets`, `assets-3` |
| Employees and payroll | Job title, attendance ID, salary basis, hourly value and linked login. Add/edit employee, individual overrides, attendance and salary settings, holidays, Excel attendance import. Visible schedule, weekly holiday, overtime/late factors, grace period and monthly divisor. | `staff`, `staff-3` through `-6`, `staff-10`, `-11` |
| Activity history | Period, user, action, entity and text filters. Record links, stage notes and numbered pages. | `history` |
| Reports | Today, week, month, prior month, year and custom dates. Comparative sales, collections, expenses, net movements, estimated profit, average order and account movements. Print/PDF, print tables, Excel, treasury, products and tracking links. Search, page length, pagination. Tables for debts, expenses, sales invoices, transfers, purchases, inventory and employee payments. | `reports`, `reports-19` through `-24` |
| Meters and waste | Machine dropdown, dates, retrieve consumption, machine settings with material associations and report archive. No actual meter reading entered. | `meters`, `meters-4`, `meters-5` |
| Users and permissions | Account count, add user, full name, login, state, edit, change password, permissions and deactivate. Permissions dialog separates screens from actions for sales, payments, customers, employees, suppliers, expenses, assets, inventory and pricing. | `roles`, `roles-3`, `roles-6` |

## Work order editors

| Editor | Fields or secondary controls observed | Evidence |
|---|---|---|
| Offset paper | Item, quantity, pulls, stock with balance, print size, units per sheet, trim presets or dimensions, die construction, waste sheets or percent, sheets/cost, press, sides, colours, plates, runs and prices. Additional services per piece, sheet side or job, manual service, margin, final price, price per thousand, notes, optional image and work print. | `invoice-paper`, `invoices-32`, `-35`, `-36`, `-41`, `-43`, `-46`, `-53`, `-78`, `offset-edit` |
| Carbonless books and bound books | Original/copy count, books, sets, size and stock. Book mode separates copies, sheets per copy, calculated printed pages and inside paper. | `invoice-ncr`, `invoice-book` |
| Digital | Product type, quantity, dimensions in cm, stock and sheet availability, settings, ready services, direct sale and books. | `invoices-11`, `dg-tab-*` |
| Outdoor, indoor and DTF | Detailed pricing, quick sale and products. Material, inventory link, roll width, waste method and dimensions. Units include metres, grams and millilitres. | `invoices-12`, `od-tab-*` |
| Screen | Item, quantity, garment/product, fabric, colour and dark-stock underbase explanation. | `invoices-13` |
| Laser | Sheet, raised letters and per-piece engraving. Operation, repeatable shapes, dimensions, customer or stocked sheet, thickness, spacing and waste. | `invoices-14`, `lzP_*` |
| Carton | Regular, die-cut, sheet and divider. Corrugated, board or laminated. Inside dimensions in mm, flute, roll width and liner choices by weight. | `invoices-15`, `crS_*`, `crM_*` |
| Outsourced | Item, optional supplier and new supplier, material, quantity, dimensions, serial, specifications, unit sale/cost, totals, difference, attachments. | `invoices-16`, `external-add`, `mixed` |
| Direct sale | Categories, individual products, retail price, quantity tiers and available units. | `invoices-17` |

## Boundaries and failed attempts

Some secondary stock buttons, employee and supplier icons produced indistinguishable captures. Treat these as visible controls only. An early invoice print attempt timed out. We subsequently opened both documents from tracking with physical printing suppressed. No distinct global settings page was established beyond embedded configuration and the permissions label. The quote conversion destination opened but the captured basket was empty. We cannot establish save, rollback, interruption, expiry enforcement, stock adjustments or permissions from this demo. Hidden screens, every row-specific variant, every input error and every nested dialog have not been verified.
