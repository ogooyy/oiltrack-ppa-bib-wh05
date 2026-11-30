import type { RoleCode } from "@/lib/server/session";
import {
  Gauge, CalendarClock, PackagePlus, PackageMinus, ArrowLeftRight, SlidersHorizontal, History, Fuel, Hourglass,
  Container, FileText, FileStack, Boxes, Truck, Building2, Droplets, ListChecks, Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  roles?: RoleCode[];   // undefined = all active users
}
export interface NavGroup { label: string; items: NavItem[] }

const ALL_OPS: RoleCode[] = ["SUPERVISOR", "OPERATOR"];

// Menu sengaja ringkas (7 fungsi inti). Modul lain (dashboard, opname, reports, audit, dsb.) tetap ada di kode
// dan bisa dibuka lewat URL, tapi tidak ditampilkan.
export const NAV: NavGroup[] = [
  { label: "Stok", items: [
    { label: "Stok Realtime", href: "/stock", icon: Gauge },
    { label: "Histori Shift & Harian", href: "/shift", icon: CalendarClock },
    { label: "Riwayat Transaksi", href: "/transactions/history", icon: History },
  ]},
  { label: "Transaksi WH05", items: [
    { label: "Penerimaan", href: "/transactions/receiving", icon: PackagePlus, roles: ALL_OPS },
    { label: "Pengeluaran", href: "/transactions/issuing", icon: PackageMinus, roles: ALL_OPS },
    { label: "Transfer ke Lube Station", href: "/transactions/transfer", icon: ArrowLeftRight, roles: ["SUPERVISOR", "OPERATOR", "LUBE_PIC"] },
    { label: "Stock Adjustment", href: "/transactions/adjustment", icon: SlidersHorizontal, roles: ALL_OPS },
  ]},
  { label: "Fill Up Vendor", items: [
    { label: "Fill Up / ReStock", href: "/supply/fillup", icon: Fuel },
    { label: "Outstanding per Vendor", href: "/supply/outstanding", icon: Hourglass },
  ]},
  { label: "IBC & Grease Tank", items: [
    { label: "Delivery Note", href: "/containers/dn", icon: FileText },
    { label: "Daftar IBC / GT", href: "/containers", icon: Container },
  ]},
  { label: "Dokumen", items: [
    { label: "Material Request (MR)", href: "/documents/mr", icon: FileStack },
  ]},
  { label: "Master Data", items: [
    { label: "Material", href: "/master/materials", icon: Boxes },
    { label: "Vendor", href: "/master/vendors", icon: Truck },
    { label: "Lube Station", href: "/master/lube-stations", icon: Droplets },
    { label: "Material per LS", href: "/master/lube-station-materials", icon: ListChecks },
    { label: "Department", href: "/master/departments", icon: Building2 },
    { label: "User", href: "/master/users", icon: Users, roles: ["SUPER_ADMIN"] },
  ]},
];
