import "server-only";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { ReportColumn } from "../reports";
import { APP_TZ } from "@/lib/utils";

const s = StyleSheet.create({
  page: { padding: 24, fontSize: 7, fontFamily: "Helvetica", color: "#172B4D" },
  head: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8, borderBottomWidth: 2, borderBottomColor: "#102C46", paddingBottom: 6 },
  title: { fontSize: 12, fontFamily: "Helvetica-Bold", color: "#102C46" },
  sub: { fontSize: 7, color: "#64748B", marginTop: 2 },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#E2E8F0" },
  th: { backgroundColor: "#102C46", color: "#FFFFFF", fontFamily: "Helvetica-Bold", padding: 3 },
  td: { padding: 3 },
  foot: { position: "absolute", bottom: 12, left: 24, right: 24, flexDirection: "row", justifyContent: "space-between", color: "#64748B", fontSize: 6 },
});

const fmt = (c: ReportColumn, v: unknown) => {
  if (v === null || v === undefined || v === "") return "";
  if (c.type === "qty") return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(Number(v));
  if (c.type === "pct") return `${Number(v).toFixed(1)}%`;
  if (c.type === "datetime") return new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, dateStyle: "short", timeStyle: "short" }).format(new Date(String(v)));
  if (c.type === "date") return String(v).slice(0, 10);
  if (c.type === "status") return String(v).replaceAll("_", " ");
  return String(v);
};

export async function tablePdf(title: string, subtitle: string, columns: ReportColumn[], rows: Record<string, unknown>[], totals: Record<string, unknown>[]) {
  const weights = columns.map((c) => c.width ?? (c.type === "qty" || c.type === "int" || c.type === "pct" ? 9 : 12));
  const sum = weights.reduce((a, b) => a + b, 0);
  const w = (i: number) => `${(weights[i] / sum) * 100}%`;
  const right = (c: ReportColumn) => (c.type === "qty" || c.type === "int" || c.type === "pct" ? "right" : "left");
  const printed = new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, dateStyle: "medium", timeStyle: "short" }).format(new Date());
  const doc = (
    <Document title={`OILTRACK - ${title}`} author="OILTRACK">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.head} fixed>
          <View><Text style={s.title}>OILTRACK — {title}</Text><Text style={s.sub}>{subtitle}</Text></View>
          <View><Text style={s.sub}>PT Putra Perkasa Abadi · Jobsite BIB · SCM · WH05</Text><Text style={s.sub}>Dicetak {printed} WITA</Text></View>
        </View>
        <View style={s.tr} fixed>{columns.map((c, i) => <Text key={c.key} style={[s.th, { width: w(i), textAlign: right(c) }]}>{c.label}</Text>)}</View>
        {rows.map((r, ri) => (
          <View key={ri} style={[s.tr, ri % 2 ? { backgroundColor: "#F8FAFC" } : {}]} wrap={false}>
            {columns.map((c, i) => <Text key={c.key} style={[s.td, { width: w(i), textAlign: right(c) }]}>{fmt(c, r[c.key])}</Text>)}
          </View>
        ))}
        {rows.length === 0 && <Text style={{ padding: 12, color: "#64748B" }}>Tidak ada data untuk filter ini.</Text>}
        {totals.length > 0 && (
          <View style={{ marginTop: 8 }} wrap={false}>
            <Text style={{ fontFamily: "Helvetica-Bold", color: "#102C46", marginBottom: 2 }}>Summary per UOM</Text>
            {totals.map((t) => (
              <Text key={String(t.uom)}>{String(t.uom)}: {Object.entries(t).filter(([k]) => k !== "uom").map(([k, v]) => `${columns.find((c) => c.key === k)?.label ?? k} ${new Intl.NumberFormat("id-ID").format(Number(v))}`).join(" · ")}</Text>
            ))}
          </View>
        )}
        <View style={s.foot} fixed>
          <Text>{rows.length} baris</Text>
          <Text render={({ pageNumber, totalPages }) => `Halaman ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
