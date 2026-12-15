import type { RoleCode } from "@/lib/server/session";
import {
  LayoutDashboard, ShieldCheck, Gauge, Fuel, PackagePlus, PackageMinus, Inbox, History, CalendarRange, Container, Boxes, MapPin, Truck, Users, ScrollText,
  ClipboardCheck, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  roles?: RoleCode[];   // undefined = all active users
}
export interface NavGroup { label: string; items: NavItem[] }

const OPS: RoleCode[] = ["ADMIN", "OPERATOR", "OILMAN"];

// Menu mengikuti Inventory OGDC.
export const NAV: NavGroup[] = [
  { label: "Monitoring", items: [
    { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
    { label: "Stok & Rekap Shift", href: "/stock", icon: Gauge },
    { label: "Readiness", href: "/readiness", icon: ShieldCheck },
  ]},
  { label: "Transaksi", items: [
    { label: "Data IN", href: "/data-in", icon: PackagePlus, roles: OPS },
    { label: "Data OUT", href: "/data-out", icon: PackageMinus, roles: [...OPS, "GENERAL"] },
    { label: "Transfer ke LT", href: "/transfer-lt", icon: Fuel, roles: OPS },
    { label: "Pengajuan OUT", href: "/out-requests", icon: Inbox, roles: ["ADMIN", "GENERAL"] },
    { label: "Stock Opname", href: "/opname", icon: ClipboardCheck, roles: OPS },
    { label: "Riwayat", href: "/history", icon: History },
  ]},
  { label: "Supply", items: [
    { label: "Rencana & Realisasi", href: "/plans", icon: CalendarRange, roles: ["ADMIN", "OPERATOR", "OILMAN", "VENDOR"] },
    { label: "Input & Monitoring IBC", href: "/ibc", icon: Container, roles: OPS },
  ]},
  { label: "Master", items: [
    { label: "Master Material", href: "/master/materials", icon: Boxes, roles: [...OPS, "VENDOR"] },
    { label: "Populasi SLOC", href: "/master/slocs", icon: MapPin, roles: ["ADMIN"] },
    { label: "Master Vendor", href: "/master/vendors", icon: Truck, roles: ["ADMIN"] },
    { label: "Manage User", href: "/master/users", icon: Users, roles: ["SUPER_ADMIN"] },
    { label: "Log Aktivitas", href: "/master/audit", icon: ScrollText, roles: ["SUPER_ADMIN"] },
  ]},
];
