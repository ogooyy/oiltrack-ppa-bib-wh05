import type { RoleCode } from "@/lib/server/session";
import {
  LayoutDashboard, Gauge, CalendarClock, PackagePlus, PackageMinus, ArrowLeftRight, ClipboardCheck, SlidersHorizontal,
  History, Fuel, Hourglass, Trophy, Mail, Container, Cylinder, FileText, Route, FileStack, FileSpreadsheet,
  BarChart3, Boxes, Truck, Warehouse, Building2, Droplets, ListChecks, Users, Settings, ShieldCheck, FolderArchive, Layers,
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

export const NAV: NavGroup[] = [
  { label: "Overview", items: [
    { label: "Executive Dashboard", href: "/dashboard", icon: LayoutDashboard },
    { label: "Stock Monitoring", href: "/stock", icon: Gauge },
    { label: "Shiftly & Daily Summary", href: "/shift", icon: CalendarClock },
  ]},
  { label: "Transactions", items: [
    { label: "Receiving", href: "/transactions/receiving", icon: PackagePlus, roles: ALL_OPS },
    { label: "Issuing", href: "/transactions/issuing", icon: PackageMinus, roles: ALL_OPS },
    { label: "Stock Transfer", href: "/transactions/transfer", icon: ArrowLeftRight, roles: ["SUPERVISOR", "OPERATOR", "LUBE_PIC"] },
    { label: "Stock Opname", href: "/transactions/opname", icon: ClipboardCheck, roles: ALL_OPS },
    { label: "Stock Adjustment", href: "/transactions/adjustment", icon: SlidersHorizontal, roles: ALL_OPS },
    { label: "Transaction History", href: "/transactions/history", icon: History },
  ]},
  { label: "Supply Management", items: [
    { label: "Fill Up / ReStock", href: "/supply/fillup", icon: Fuel },
    { label: "Outstanding Supply", href: "/supply/outstanding", icon: Hourglass },
    { label: "Vendor Performance", href: "/supply/vendor-performance", icon: Trophy },
    { label: "Email History", href: "/supply/email-history", icon: Mail, roles: ["SUPPLY_PIC", "SUPERVISOR"] },
  ]},
  { label: "Container Management", items: [
    { label: "IBC Monitoring", href: "/containers?type=IBC", icon: Container },
    { label: "Grease Tank Monitoring", href: "/containers?type=GREASE_TANK", icon: Cylinder },
    { label: "Delivery Note", href: "/containers/dn", icon: FileText },
    { label: "Container Movement History", href: "/containers/movements", icon: Route },
  ]},
  { label: "Document Management", items: [
    { label: "Material Request (MR)", href: "/documents/mr", icon: FileStack },
    { label: "Transfer Form", href: "/documents/transfer-forms", icon: FileSpreadsheet },
    { label: "Delivery Note Archive", href: "/containers/dn?archive=1", icon: FolderArchive },
    { label: "Fill Up Archive", href: "/supply/fillup?archive=1", icon: FolderArchive },
    { label: "Document Templates", href: "/documents/templates", icon: Layers },
  ]},
  { label: "Reporting", items: [
    { label: "Reports", href: "/reports", icon: BarChart3 },
  ]},
  { label: "Master Data", items: [
    { label: "Material Master", href: "/master/materials", icon: Boxes },
    { label: "Vendor Master", href: "/master/vendors", icon: Truck },
    { label: "Warehouse & Location", href: "/master/locations", icon: Warehouse },
    { label: "Department", href: "/master/departments", icon: Building2 },
    { label: "Lube Station", href: "/master/lube-stations", icon: Droplets },
    { label: "Material per LS", href: "/master/lube-station-materials", icon: ListChecks },
    { label: "Container Master", href: "/master/containers", icon: Container },
    { label: "User Management", href: "/master/users", icon: Users, roles: ["SUPER_ADMIN"] },
    { label: "System Settings", href: "/master/settings", icon: Settings, roles: ["SUPER_ADMIN"] },
    { label: "Audit Trail", href: "/master/audit", icon: ShieldCheck, roles: ["SUPER_ADMIN"] },
  ]},
];
