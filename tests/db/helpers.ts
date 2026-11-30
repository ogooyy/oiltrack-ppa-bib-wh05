import { Client } from "pg";
import { randomUUID } from "node:crypto";

export const DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/oiltrack_test";

export async function connect(): Promise<Client> {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  return c;
}

/** Switch a connection to act as an authenticated Supabase user (RLS + auth.uid()). */
export async function actAs(c: Client, userId: string | null) {
  await c.query("reset role");
  if (userId) {
    await c.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false)", [userId]);
    await c.query("set role authenticated");
  } else {
    await c.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

export async function rpc<T = Record<string, unknown>>(c: Client, fn: string, ...args: unknown[]): Promise<T> {
  const params = args.map((_, i) => `$${i + 1}`).join(", ");
  const r = await c.query(`select public.${fn}(${params}) as r`, args.map((a) => (typeof a === "object" && a !== null && !Array.isArray(a) ? JSON.stringify(a) : a)));
  return r.rows[0].r as T;
}

export const key = () => randomUUID();

export interface Fixture {
  admin: string; supervisor: string; operator: string; operator2: string; supply: string; lubePic: string; viewer: string;
  vendorSefas: string; vendorPpn: string; material: string; grease: string; department: string;
  lubeStation: string; lubeLocation: string; whLocation: string; transitLocation: string;
}

/** Test-only fixtures, created in the isolated local test database. */
export async function seedFixture(c: Client): Promise<Fixture> {
  await actAs(c, null);
  const mkUser = async (email: string, role: string, location?: string) => {
    const u = await c.query("insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, jsonb_build_object('full_name', $1::text), jsonb_build_object('oiltrack_invited', true)) returning id", [email]);
    const id = u.rows[0].id as string;
    await c.query("insert into public.user_roles (user_id, role_code, location_id) values ($1, $2, $3)", [id, role, location ?? null]);
    return id;
  };
  const q1 = async (sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows[0];
  const whLocation = (await q1("select id from locations where code = 'WH05'")).id;
  const transitLocation = (await q1("select id from locations where code = 'WH05-TRANSIT'")).id;
  const lubeLocation = (await q1("insert into locations (code, name, location_type) values ('TEST-LS1','TEST Lube Station 1','LUBE_STATION') returning id")).id;
  const lubeStation = (await q1("insert into lube_stations (code, name, location_id) values ('TEST-LS1','TEST Lube Station 1',$1) returning id", [lubeLocation])).id;
  const department = (await q1("insert into departments (code, name, cost_center) values ('TEST-PLANT','TEST Plant','CC-TEST') returning id")).id;
  const vendorSefas = (await q1("select id from vendors where code = 'SEFAS'")).id;
  const vendorPpn = (await q1("select id from vendors where code = 'PPN'")).id;
  const cat = (await q1("select id from material_categories where code = 'ENGINE_OIL'")).id;
  const gcat = (await q1("select id from material_categories where code = 'GREASE'")).id;
  const material = (await q1(
    "insert into materials (material_code, description, category_id, base_uom, min_stock, max_stock, safety_stock, reorder_point, preferred_vendor_id) values ('TEST-EO-15W40','TEST Engine Oil 15W-40',$1,'L',1000,20000,1000,2000,$2) returning id",
    [cat, vendorSefas])).id;
  const grease = (await q1(
    "insert into materials (material_code, description, category_id, base_uom, safety_stock, preferred_vendor_id) values ('TEST-GR-EP2','TEST Grease EP2',$1,'KG',100,$2) returning id",
    [gcat, vendorSefas])).id;
  return {
    admin: await mkUser("admin@test.local", "SUPER_ADMIN"),
    supervisor: await mkUser("spv@test.local", "SUPERVISOR"),
    operator: await mkUser("op@test.local", "OPERATOR"),
    operator2: await mkUser("op2@test.local", "OPERATOR"),
    supply: await mkUser("supply@test.local", "SUPPLY_PIC"),
    lubePic: await mkUser("lube@test.local", "LUBE_PIC", lubeLocation),
    viewer: await mkUser("viewer@test.local", "VIEWER"),
    vendorSefas, vendorPpn, material, grease, department, lubeStation, lubeLocation, whLocation, transitLocation,
  };
}

export async function balance(c: Client, location: string, material: string): Promise<number> {
  await actAs(c, null);
  const r = await c.query("select coalesce((select qty from inventory_balances where location_id=$1 and material_id=$2),0)::float as q", [location, material]);
  return r.rows[0].q;
}
