import "server-only";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { APP_TZ } from "@/lib/utils";

/**
 * Modular document renderer. Business data is mapped into a neutral DocModel; the visual
 * template (title, labels, signature boxes, footer, watermark) comes from document_templates.config.
 * Replacing a template = editing that config (or adding a new renderer here) — no business logic changes.
 */
export interface TemplateConfig { title?: string; watermark?: string; signatures?: string[]; footer?: string; company?: string; subtitle?: string }
export interface DocModel {
  docNo: string;
  headerFields: [string, string][];
  columns: { label: string; width: number; align?: "left" | "right" }[];
  rows: string[][];
  notes?: string;
  status?: string;
}

const s = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: "Helvetica", color: "#172B4D" },
  top: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: "#102C46", paddingBottom: 8, marginBottom: 12 },
  brand: { fontSize: 14, fontFamily: "Helvetica-Bold", color: "#102C46", letterSpacing: 1 },
  small: { fontSize: 8, color: "#64748B" },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", textAlign: "right", color: "#102C46" },
  grid: { flexDirection: "row", flexWrap: "wrap", marginBottom: 12 },
  cell: { width: "50%", flexDirection: "row", paddingVertical: 2 },
  k: { width: 110, color: "#64748B" },
  v: { flex: 1, fontFamily: "Helvetica-Bold" },
  th: { flexDirection: "row", backgroundColor: "#102C46", color: "#FFFFFF", fontFamily: "Helvetica-Bold" },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#CBD5E1" },
  td: { padding: 4 },
  sigRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 28 },
  sig: { width: "30%", alignItems: "center" },
  sigLine: { marginTop: 48, borderTopWidth: 0.7, borderTopColor: "#172B4D", width: "100%", paddingTop: 3, textAlign: "center" },
  wm: { position: "absolute", top: 330, left: 60, fontSize: 64, color: "#F59E0B", opacity: 0.12, transform: "rotate(-30deg)", fontFamily: "Helvetica-Bold" },
  foot: { position: "absolute", bottom: 18, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#64748B" },
});

export async function renderDocument(cfg: TemplateConfig, m: DocModel) {
  const printed = new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, dateStyle: "medium", timeStyle: "short" }).format(new Date());
  const total = m.columns.reduce((a, c) => a + c.width, 0);
  const w = (x: number) => `${(x / total) * 100}%`;
  const doc = (
    <Document title={`${cfg.title ?? "Document"} ${m.docNo}`} author="OILTRACK">
      <Page size="A4" style={s.page}>
        {cfg.watermark ? <Text style={s.wm} fixed>{cfg.watermark}</Text> : null}
        <View style={s.top}>
          <View><Text style={s.brand}>OILTRACK</Text><Text style={s.small}>{cfg.company ?? "PT Putra Perkasa Abadi · Jobsite Borneo Indobara (BIB)"}</Text><Text style={s.small}>{cfg.subtitle ?? "Supply Chain Management · Warehouse WH05"}</Text></View>
          <View><Text style={s.title}>{cfg.title ?? "DOCUMENT"}</Text><Text style={[s.small, { textAlign: "right" }]}>{m.docNo}</Text>{m.status ? <Text style={[s.small, { textAlign: "right" }]}>Status: {m.status}</Text> : null}</View>
        </View>
        <View style={s.grid}>{m.headerFields.map(([k, v]) => <View key={k} style={s.cell}><Text style={s.k}>{k}</Text><Text style={s.v}>{v || "-"}</Text></View>)}</View>
        <View style={s.th}>{m.columns.map((c) => <Text key={c.label} style={[s.td, { width: w(c.width), textAlign: c.align ?? "left" }]}>{c.label}</Text>)}</View>
        {m.rows.map((r, i) => <View key={i} style={s.tr} wrap={false}>{r.map((v, j) => <Text key={j} style={[s.td, { width: w(m.columns[j].width), textAlign: m.columns[j].align ?? "left" }]}>{v}</Text>)}</View>)}
        {m.notes ? <Text style={{ marginTop: 10 }}><Text style={{ fontFamily: "Helvetica-Bold" }}>Catatan: </Text>{m.notes}</Text> : null}
        <View style={s.sigRow} wrap={false}>
          {(cfg.signatures ?? ["Prepared By", "Checked By", "Approved By"]).map((label) => (
            <View key={label} style={s.sig}><Text style={s.small}>{label}</Text><Text style={s.sigLine}>( ............................ )</Text></View>
          ))}
        </View>
        <View style={s.foot} fixed>
          <Text>{cfg.footer ?? ""}</Text>
          <Text render={({ pageNumber, totalPages }) => `Dicetak ${printed} WITA · ${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
