"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Heart,
  Save,
  FileText,
  FolderOpen,
  Trash2,
  RotateCcw,
  Loader2,
  Plus,
  ClipboardList,
  Copy,
} from "lucide-react";
import { toast } from "sonner";
import { useCotizacionStore, type CotizacionItem } from "@/store/cotizacion";
import {
  useWeddingListFormStore,
  WEDDING_QUOTE_OPTIONS,
  clampCuotas,
  computeWeddingGift,
  isManualQuoteType,
  isWeddingQuoteType,
  normalizeWeddingItemMeta,
  type WeddingItemMeta,
  type WeddingQuoteType,
} from "@/store/wedding-list";
import { formatPYG } from "@/lib/format";

const AZUL = "#155789";
const AZUL_OSCURO = "#0d3d5e";
const DORADO = "#D9B86B";
const DORADO_OSCURO = "#b89853";

/** Datos de la cotización ya calculada, que se incluyen en el PDF de bodas. */
export interface WeddingPdfData {
  planes: { letra: string; cuotas: number; valorPorCuota: number; total: number; entregaPersonalizada?: number }[];
  planesSinEntrega:
    | { letra: string; cuotas: number; valorPorCuota: number; total: number; fechas: string[] }[]
    | null;
  mostrarConEntrega: boolean;
  mostrarSinEntrega: boolean;
  contadoOriginal: number;
  contadoAjustado: number;
  contadoMarginPct: number;
}

interface SavedItem {
  id: string;
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  giverName: string | null;
  giverPhone: string | null;
  giverCi: string | null;
  quoteType: string;
  quoteCuotas: number;
  quotedAmount: number;
  data: string;
}

interface SavedList {
  id: string;
  title: string;
  eventDate: string | null;
  notes: string | null;
  vendorName: string;
  createdAt: string;
  items: SavedItem[];
}

interface WeddingListSectionProps {
  // Orden del módulo (pedido del dueño): primero el cuadro de DATOS de
  // la lista (01), abajo AGREGAR PRODUCTOS (02, en sales-panel) y por
  // último la tabla de REGALOS Y ENTREGANTES con resumen y documentos
  // (03). El estado vive en los stores, así que ambas partes comparten
  // los mismos datos sin duplicar lógica.
  parte?: "datos" | "regalos";
  pdfData: WeddingPdfData;
  /** Avisa al panel que los items cambiaron para invalidar cálculos previos. */
  onItemsLoaded: () => void;
  /** Lleva el foco al buscador de productos para agregar otro regalo. */
  onAddGift?: () => void;
}

const inputClass =
  "w-full h-10 px-3 rounded-[9px] border border-[#d7d2c7] bg-white text-xs font-semibold text-stone-800 outline-none transition-shadow focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20";
const selectClass =
  "h-10 px-2.5 rounded-[9px] border border-[#d7d2c7] text-xs font-semibold bg-white outline-none transition-shadow focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20";
const labelClass =
  "block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1.5";
const campoGrandeClass =
  "w-full h-11 px-3 rounded-[9px] border border-[#d7d2c7] bg-white text-sm font-semibold text-stone-800 outline-none transition-shadow focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20";

// Encabezado de sección numerada, mismo lenguaje corporativo del
// Pedido Especial: chip azul marino con número dorado + regla dorada.
function EncabezadoBodas({
  numero,
  titulo,
  detalle,
}: {
  numero: string;
  titulo: string;
  detalle: string;
}) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <span
        className="inline-flex h-8 w-10 shrink-0 items-center justify-center rounded-[8px] text-[12px] font-black tracking-wider"
        style={{ backgroundColor: AZUL_OSCURO, color: DORADO, boxShadow: "inset 0 -2px 0 #d9b86b" }}
      >
        {numero}
      </span>
      <div className="min-w-0">
        <h3
          className="text-[13px] font-black uppercase tracking-[0.08em] leading-none"
          style={{ color: AZUL_OSCURO }}
        >
          {titulo}
        </h3>
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400 mt-1">
          {detalle}
        </p>
      </div>
      <span
        className="ml-2 hidden sm:block h-px flex-1"
        style={{ background: "linear-gradient(to right, rgba(217,184,107,0.85), rgba(217,184,107,0.08))" }}
        aria-hidden="true"
      />
    </div>
  );
}

export function WeddingListSection({
  parte = "regalos",
  pdfData,
  onItemsLoaded,
  onAddGift,
}: WeddingListSectionProps) {
  const items = useCotizacionStore((s) => s.items);
  const setItems = useCotizacionStore((s) => s.setItems);
  const removeItem = useCotizacionStore((s) => s.removeItem);

  const {
    title,
    eventDate,
    notes,
    loadedListId,
    itemMeta,
    setField,
    setLoadedListId,
    setItemMeta,
    setItemMetaMap,
    removeItemMeta,
    clearForm,
  } = useWeddingListFormStore();

  const [savedLists, setSavedLists] = useState<SavedList[]>([]);
  const [showSaved, setShowSaved] = useState(false);
  const [loadingLists, setLoadingLists] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingCopy, setSavingCopy] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [generatingListado, setGeneratingListado] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Cada fila de la tabla: el producto del carrito + los datos del regalo.
  const rows = items.map((item) => {
    const meta = itemMeta[item.productId] ?? normalizeWeddingItemMeta(null);
    const values = computeWeddingGift(item, meta);
    return { item, meta, values };
  });

  const totalContado = rows.reduce(
    (sum, r) => sum + r.item.priceContado * r.item.quantity,
    0
  );
  const totalCotizado = rows.reduce((sum, r) => sum + r.values.total, 0);
  const asignados = rows.filter((r) => r.meta.giverName.trim()).length;

  const fetchLists = useCallback(async () => {
    setLoadingLists(true);
    try {
      const res = await fetch("/api/wedding-lists", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setSavedLists(data.lists ?? []);
    } catch {
      // silencioso: no bloquea el cotizador si falla la carga
    } finally {
      setLoadingLists(false);
    }
  }, []);

  useEffect(() => {
    // Las guardadas solo se listan en la parte de regalos (03).
    if (parte === "regalos") void fetchLists();
  }, [fetchLists, parte]);

  const guardarLista = async (asNew: boolean) => {
    if (!title.trim()) {
      toast.error("Escribí el título de los novios (ej: Juan & María)");
      return;
    }
    if (items.length === 0) {
      toast.error("Agregá productos al carrito para guardar la lista");
      return;
    }
    const setBusy = asNew ? setSavingCopy : setSaving;
    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        eventDate,
        notes,
        items: rows.map(({ item, meta, values }) => ({
          ...item,
          giverName: meta.giverName.trim(),
          giverPhone: meta.giverPhone.trim(),
          giverCi: meta.giverCi.trim(),
          quoteType: meta.quoteType,
          quoteCuotas: values.cuotas,
          quotedAmount: values.total,
          manualAmount: meta.manualAmount,
        })),
      };
      // Si estoy editando una lista guardada, GUARDAR actualiza esa misma.
      // GUARDAR COMO NUEVA siempre crea una lista aparte con el presupuesto actual.
      const actualizar = Boolean(loadedListId) && !asNew;
      const res = await fetch("/api/wedding-lists", {
        method: actualizar ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          actualizar ? { id: loadedListId, ...payload } : payload
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error al guardar");
      setLoadedListId(data.list.id);
      toast.success(
        actualizar
          ? "Lista de bodas actualizada con los regalos y entregantes"
          : asNew
            ? "Nueva lista de bodas guardada a partir de este presupuesto"
            : "Lista de bodas guardada con éxito"
      );
      await fetchLists();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la lista");
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () => void guardarLista(false);
  const handleGuardarComoNueva = () => void guardarLista(true);

  // Descarga un PDF ya generado por la API.
  const descargarPdf = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const nombreNovios = () =>
    (title.trim() || "Novios")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, "_")
      .replace(/[^\w-]/g, "");

  const handleGenerarPDF = async () => {
    if (items.length === 0) {
      toast.error("No hay productos en la lista para generar el PDF");
      return;
    }
    setGeneratingPdf(true);
    try {
      const payload = {
        title: title.trim() || "Lista de Bodas",
        eventDate,
        notes,
        items: rows.map(({ item, meta, values }) => ({
          sku: item.sku,
          name: item.name,
          quantity: item.quantity,
          priceContado: item.priceContado,
          subtotalContado: item.priceContado * item.quantity,
          giverName: meta.giverName.trim(),
          giverPhone: meta.giverPhone.trim(),
          giverCi: meta.giverCi.trim(),
          quoteType: meta.quoteType,
          quoteCuotas: values.cuotas,
          quoteLabel: values.modeLabel,
          quotedUnit: values.perCuota,
          quotedTotal: values.total,
        })),
        contadoOriginal: pdfData.contadoOriginal,
        contadoAjustado: pdfData.contadoAjustado,
        contadoMarginPct: pdfData.contadoMarginPct,
        planes: pdfData.planes,
        planesSinEntrega: pdfData.planesSinEntrega,
        mostrarConEntrega: pdfData.mostrarConEntrega,
        mostrarSinEntrega: pdfData.mostrarSinEntrega,
      };
      const res = await fetch("/api/wedding-lists/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Error al generar el PDF");
      }
      descargarPdf(await res.blob(), `VIZA-ListaBodas-${nombreNovios()}.pdf`);
      toast.success("PDF de la lista de bodas generado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el PDF");
    } finally {
      setGeneratingPdf(false);
    }
  };

  // LISTADO: misma tabla de regalos y entregantes, con un diseño distinto.
  // A propósito NO incluye las opciones de financiación del presupuesto.
  const handleGenerarListado = async () => {
    if (items.length === 0) {
      toast.error("No hay productos en la lista para generar el listado");
      return;
    }
    setGeneratingListado(true);
    try {
      const payload = {
        title: title.trim() || "Lista de Bodas",
        eventDate,
        notes,
        items: rows.map(({ item, meta }) => ({
          sku: item.sku,
          name: item.name,
          quantity: item.quantity,
          giverName: meta.giverName.trim(),
          giverPhone: meta.giverPhone.trim(),
          giverCi: meta.giverCi.trim(),
        })),
      };
      const res = await fetch("/api/wedding-lists/listado", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Error al generar el listado");
      }
      descargarPdf(await res.blob(), `VIZA-ListadoBodas-${nombreNovios()}.pdf`);
      toast.success("Listado de regalos generado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el listado");
    } finally {
      setGeneratingListado(false);
    }
  };

  const handleCargar = (list: SavedList) => {
    try {
      const restaurados = list.items
        .map((it) => JSON.parse(it.data) as CotizacionItem)
        .filter((it) => it && it.productId && typeof it.priceContado === "number");
      if (restaurados.length === 0) throw new Error("sin items válidos");

      const metaMap: Record<string, WeddingItemMeta> = {};
      for (const saved of list.items) {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(saved.data) as Record<string, unknown>;
        } catch {
          parsed = {};
        }
        const quoteType: WeddingQuoteType = isWeddingQuoteType(saved.quoteType)
          ? saved.quoteType
          : isWeddingQuoteType(parsed.quoteType)
            ? parsed.quoteType
            : "contado";
        const manualSaved =
          String(parsed.manualAmount ?? "").replace(/[^\d]/g, "") ||
          (isManualQuoteType(quoteType) && Number(saved.quotedAmount) > 0
            ? String(Math.round(Number(saved.quotedAmount)))
            : "");
        metaMap[saved.productId] = normalizeWeddingItemMeta({
          giverName: saved.giverName ?? parsed.giverName ?? "",
          giverPhone: saved.giverPhone ?? parsed.giverPhone ?? "",
          giverCi: saved.giverCi ?? parsed.giverCi ?? "",
          quoteType,
          quoteCuotas: saved.quoteCuotas || parsed.quoteCuotas || 12,
          manualAmount: manualSaved,
        });
      }

      setItems(restaurados);
      setItemMetaMap(metaMap);
      setField("title", list.title);
      setField("eventDate", list.eventDate ?? "");
      setField("notes", list.notes ?? "");
      setLoadedListId(list.id);
      setShowSaved(false);
      onItemsLoaded();
      toast.success(`Lista "${list.title}" cargada con sus regalos y entregantes`);
    } catch {
      toast.error("No se pudo cargar la lista guardada");
    }
  };

  const handleEliminar = async (list: SavedList) => {
    if (!confirm(`¿Borrar la lista de bodas "${list.title}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    setDeletingId(list.id);
    try {
      const res = await fetch(
        `/api/wedding-lists?id=${encodeURIComponent(list.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Error al borrar");
      }
      if (loadedListId === list.id) setLoadedListId(null);
      toast.success("Lista borrada");
      await fetchLists();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar la lista");
    } finally {
      setDeletingId(null);
    }
  };

  const handleNueva = () => {
    clearForm();
    toast.success("Lista nueva lista para armar");
  };

  const handleQuitarRegalo = (productId: string) => {
    removeItem(productId);
    removeItemMeta(productId);
    onItemsLoaded();
  };

  // ═══ 01 · DATOS DE LA LISTA DE BODAS (primero, pedido del dueño) ═══
  if (parte === "datos") {
    return (
      <section className="rounded-[14px] border border-[#ded9ce] bg-white shadow-[0_2px_10px_rgba(13,61,94,0.06)] overflow-hidden">
        {/* Banda corporativa del módulo */}
        <div
          className="px-5 py-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            background:
              "linear-gradient(90deg, #0b2a4a 0%, #0d3d5e 55%, #155789 100%)",
            boxShadow: "inset 0 -3px 0 #d9b86b",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              style={{
                background: "linear-gradient(135deg, #b89853 0%, #D9B86B 100%)",
                color: AZUL_OSCURO,
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45)",
              }}
            >
              <Heart className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p
                className="text-[9px] font-extrabold uppercase tracking-[0.28em] leading-none"
                style={{ color: "#e5cb8a" }}
              >
                VIZA HOME
              </p>
              <h2 className="text-lg font-black uppercase tracking-[0.06em] text-white leading-tight mt-1">
                Lista de Bodas
              </h2>
              <p className="text-[11px] font-semibold text-sky-100/85 leading-none mt-1">
                Datos de los novios, regalos y entregantes en un solo lugar
              </p>
            </div>
          </div>
          <span
            className="inline-flex items-center rounded-full px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] shrink-0"
            style={
              loadedListId
                ? { backgroundColor: DORADO, color: AZUL_OSCURO }
                : {
                    backgroundColor: "rgba(255,255,255,0.10)",
                    color: "#fff",
                    border: "1px solid rgba(217,184,107,0.75)",
                  }
            }
          >
            {loadedListId ? "Editando lista guardada" : "Nueva lista"}
          </span>
        </div>

        <div className="p-5">
          <EncabezadoBodas
            numero="01"
            titulo="Datos de la lista de bodas"
            detalle="Novios · fecha · observaciones"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>
                Título de los novios <span style={{ color: DORADO_OSCURO }}>*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="Ej: Juan Pérez & María López"
                className={campoGrandeClass}
              />
            </div>
            <div>
              <label className={labelClass}>Fecha del evento (opcional)</label>
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setField("eventDate", e.target.value)}
                className={campoGrandeClass}
              />
            </div>
          </div>
          <div className="mt-3">
            <label className={labelClass}>Observaciones (opcional)</label>
            <textarea
              value={notes}
              onChange={(e) => setField("notes", e.target.value)}
              placeholder="Detalles de la boda, forma de entrega, etc."
              rows={2}
              className={`${campoGrandeClass} h-auto py-2.5 resize-none`}
            />
          </div>
          <p className="mt-3 text-[11px] font-semibold text-stone-500">
            Completá los datos de los novios y abajo agregá los productos:
            cada regalo se puede cotizar <strong>solo contado</strong> o con{" "}
            <strong>cualquier plan</strong> (cuotas, mayorista, safra, cheque
            o especial), con su entregante.
          </p>
        </div>
      </section>
    );
  }

  // ═══ 03 · REGALOS Y ENTREGANTES + RESUMEN + DOCUMENTOS ═══
  return (
    <section className="rounded-[14px] border border-[#ded9ce] bg-white p-5 shadow-[0_2px_10px_rgba(13,61,94,0.06)]">
      {/* ===== TABLA DE REGALOS Y ENTREGANTES ===== */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex-1 min-w-[240px]">
          <EncabezadoBodas
            numero="03"
            titulo="Regalos y entregantes"
            detalle="Quién regala · modalidad · valor cotizado"
          />
        </div>
          {onAddGift && (
            <button
              onClick={onAddGift}
              className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] flex items-center gap-1.5 border transition-all hover:brightness-105 shrink-0"
              style={{ backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }}
            >
              <Plus className="h-3.5 w-3.5" />
              AGREGAR REGALO
            </button>
          )}
        </div>

        {rows.length === 0 ? (
          <div
            className="rounded-[12px] border-2 border-dashed bg-[#fbfaf7] px-4 py-8 text-center"
            style={{ borderColor: "rgba(217,184,107,0.8)" }}
          >
            <span
              className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: AZUL_OSCURO, color: DORADO }}
            >
              <Heart className="h-5 w-5" />
            </span>
            <p className="text-sm font-extrabold" style={{ color: AZUL_OSCURO }}>
              Todavía no hay regalos en la lista
            </p>
            <p className="text-xs font-semibold text-stone-500 mt-1">
              Agregá productos en el paso 02 para armar la tabla de regalos.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {rows.map(({ item, meta, values }, idx) => (
              <div
                key={item.productId}
                className="relative rounded-[12px] border border-[#ded9ce] bg-white p-4 pl-5 shadow-[0_1px_4px_rgba(13,61,94,0.05)] overflow-hidden"
              >
                <span
                  className="absolute left-0 top-0 bottom-0 w-1"
                  style={{ background: "linear-gradient(to bottom, #D9B86B, #b89853)" }}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.1em]"
                        style={{ backgroundColor: AZUL_OSCURO, color: DORADO }}
                      >
                        Regalo {idx + 1}
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wide text-stone-400">
                        {item.sku} · Cant. {item.quantity}
                      </span>
                    </p>
                    <p className="font-semibold text-stone-900 text-sm leading-snug">
                      {item.name}
                    </p>
                  </div>
                  <button
                    onClick={() => handleQuitarRegalo(item.productId)}
                    className="h-8 w-8 shrink-0 rounded-[8px] border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 flex items-center justify-center transition-colors"
                    title="Quitar este regalo de la lista"
                    aria-label={`Quitar ${item.name} de la lista`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={meta.giverName}
                    onChange={(e) => setItemMeta(item.productId, { giverName: e.target.value })}
                    placeholder="Nombre de quien regala"
                    aria-label={`Nombre de quien regala ${item.name}`}
                    className={inputClass}
                  />
                  <input
                    type="tel"
                    value={meta.giverPhone}
                    onChange={(e) => setItemMeta(item.productId, { giverPhone: e.target.value })}
                    placeholder="Teléfono / WhatsApp"
                    aria-label={`Teléfono de quien regala ${item.name}`}
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={meta.giverCi}
                    onChange={(e) => setItemMeta(item.productId, { giverCi: e.target.value })}
                    placeholder="CI (opcional)"
                    aria-label={`CI de quien regala ${item.name}`}
                    className={inputClass}
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <label className="text-[9px] font-bold uppercase tracking-wide text-stone-400">
                    <span className="block mb-1">Modalidad</span>
                    <select
                      value={meta.quoteType}
                      onChange={(e) =>
                        setItemMeta(item.productId, {
                          quoteType: e.target.value as WeddingQuoteType,
                        })
                      }
                      className={selectClass}
                      aria-label={`Modalidad de cotización de ${item.name}`}
                    >
                      {WEDDING_QUOTE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {meta.quoteType === "cuota" && (
                    <label className="text-[9px] font-bold uppercase tracking-wide text-stone-400">
                      <span className="block mb-1">Cuotas / pagos</span>
                      <select
                        value={meta.quoteCuotas}
                        onChange={(e) =>
                          setItemMeta(item.productId, {
                            quoteCuotas: clampCuotas(e.target.value),
                          })
                        }
                        className={selectClass}
                        aria-label={`Cantidad de cuotas de ${item.name}`}
                      >
                        {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n === 1 ? "1 pago" : `${n} cuotas`}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {isManualQuoteType(meta.quoteType) && (
                    <label className="text-[9px] font-bold uppercase tracking-wide text-stone-400">
                      <span className="block mb-1">Total cotizado (Gs)</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={meta.manualAmount}
                        onChange={(e) =>
                          setItemMeta(item.productId, { manualAmount: e.target.value })
                        }
                        placeholder={String(Math.round(item.priceContado * item.quantity))}
                        className={`${selectClass} w-36`}
                        aria-label={`Total cotizado de ${item.name}`}
                      />
                    </label>
                  )}

                  <div className="ml-auto text-right">
                    <p className="text-[9px] font-bold uppercase tracking-wide text-stone-400">
                      {values.modeLabel}
                    </p>
                    {values.cuotas > 1 ? (
                      <>
                        <p className="text-sm font-bold text-stone-900 tabular-nums">
                          {formatPYG(values.perCuota)}{" "}
                          <span className="text-[10px] font-normal">× {values.cuotas}</span>
                        </p>
                        <p className="text-[10px] font-semibold text-stone-500 tabular-nums">
                          Total: {formatPYG(values.total)}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm font-bold text-stone-900 tabular-nums">
                        {formatPYG(values.total)}
                      </p>
                    )}
                    {!values.assigned && (
                      <p className="text-[9px] font-bold text-amber-600 uppercase">
                        Sin asignar
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

      {/* ===== RESUMEN ===== */}
      <div
        className="mt-4 rounded-[12px] p-4"
        style={{
          background: "linear-gradient(90deg, #0b2a4a 0%, #0d3d5e 55%, #155789 100%)",
          border: "1px solid rgba(217,184,107,0.75)",
          boxShadow: "inset 0 -3px 0 #d9b86b",
        }}
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div>
            <p className="text-[9px] uppercase font-extrabold tracking-[0.16em]" style={{ color: DORADO }}>
              Regalos
            </p>
            <p className="font-black text-white text-base tabular-nums mt-1">
              {rows.length}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase font-extrabold tracking-[0.16em]" style={{ color: DORADO }}>
              Asignados
            </p>
            <p className="font-black text-white text-base tabular-nums mt-1">
              {asignados} de {rows.length}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase font-extrabold tracking-[0.16em]" style={{ color: DORADO }}>
              Total contado
            </p>
            <p className="font-black text-white text-base tabular-nums mt-1">
              {formatPYG(totalContado)}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase font-extrabold tracking-[0.16em]" style={{ color: DORADO }}>
              Según modalidad
            </p>
            <p className="font-black text-white text-base tabular-nums mt-1">
              {formatPYG(totalCotizado)}
            </p>
          </div>
        </div>
        {loadedListId && (
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <button
              onClick={handleGuardarComoNueva}
              disabled={savingCopy || saving || items.length === 0 || !title.trim()}
              className="h-9 px-4 rounded-[9px] border font-extrabold text-xs flex items-center gap-1.5 transition-all hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }}
              title="Crea una lista nueva con este presupuesto sin pisar la lista original"
            >
              {savingCopy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              GUARDAR COMO NUEVA
            </button>
            <button
              onClick={handleNueva}
              className="h-9 px-4 rounded-[9px] border border-white/40 bg-white/10 text-white hover:bg-white/20 font-extrabold text-xs flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Nueva lista
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          onClick={handleSave}
          disabled={saving || savingCopy || items.length === 0 || !title.trim()}
          className="h-11 rounded-[10px] font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:brightness-105"
          style={{
            backgroundImage: `linear-gradient(to right, ${DORADO}, ${DORADO_OSCURO})`,
            color: AZUL_OSCURO,
          }}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {loadedListId ? "ACTUALIZAR LISTA" : "GUARDAR LISTA"}
        </button>
        <button
          onClick={() => setShowSaved((v) => !v)}
          className="h-11 rounded-[10px] border bg-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all hover:brightness-[0.98]"
          style={{ borderColor: "#cfd8df", color: AZUL_OSCURO }}
        >
          <FolderOpen className="h-4 w-4" />
          GUARDADAS ({savedLists.length})
        </button>
      </div>

      {/* Documentos: presupuesto completo (con financiación) y listado elegante. */}
      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          onClick={handleGenerarPDF}
          disabled={generatingPdf || items.length === 0}
          className="h-12 rounded-[10px] text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md disabled:opacity-50 transition-all hover:brightness-110"
          style={{ backgroundColor: AZUL_OSCURO }}
        >
          {generatingPdf ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileText className="h-4 w-4" />
          )}
          GENERAR PRESUPUESTO
        </button>
        <button
          onClick={handleGenerarListado}
          disabled={generatingListado || items.length === 0}
          className="h-12 rounded-[10px] font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            backgroundImage: `linear-gradient(120deg, #f6e8c6 0%, ${DORADO} 58%, ${DORADO_OSCURO} 100%)`,
            color: AZUL_OSCURO,
            border: "1px solid rgba(255,255,255,0.65)",
            boxShadow: "0 8px 20px -9px rgba(184, 152, 83, 0.65)",
          }}
        >
          {generatingListado ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ClipboardList className="h-4 w-4" />
          )}
          GENERAR LISTADO
        </button>
      </div>
      <p className="mt-1.5 text-[10px] text-stone-400 text-center">
        El listado muestra solo los regalos y entregantes, con un diseño especial:
        sin modalidades, sin planes y sin valores.
      </p>

      {showSaved && (
        <div className="mt-4 rounded-[12px] border border-[#ded9ce] bg-[#fbfaf7] p-4">
          <p
            className="text-[10px] uppercase font-extrabold tracking-[0.16em] mb-3 flex items-center gap-1.5"
            style={{ color: AZUL_OSCURO }}
          >
            <FolderOpen className="h-3.5 w-3.5" style={{ color: DORADO_OSCURO }} />
            Listas de bodas guardadas
          </p>
          {loadingLists ? (
            <p className="text-xs text-stone-500 py-2">Cargando...</p>
          ) : savedLists.length === 0 ? (
            <p className="text-xs text-stone-500 py-2">
              Todavía no hay listas guardadas.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {savedLists.map((list) => {
                const listTotal = list.items.reduce(
                  (s, it) =>
                    s + (Number(it.quotedAmount) || Number(it.subtotal) || 0),
                  0
                );
                const fecha = list.createdAt
                  ? new Date(list.createdAt).toLocaleDateString("es-PY")
                  : "";
                return (
                  <div
                    key={list.id}
                    className="rounded-[10px] border border-[#ded9ce] bg-white p-3.5 flex items-center justify-between gap-3 flex-wrap shadow-[0_1px_4px_rgba(13,61,94,0.05)]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-stone-900 truncate">
                        {list.title}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {fecha} · {list.items.length} regalo
                        {list.items.length !== 1 ? "s" : ""} · {formatPYG(listTotal)}
                        {list.eventDate ? ` · Evento: ${list.eventDate}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleCargar(list)}
                        className="h-9 px-4 rounded-[9px] text-xs font-extrabold text-white flex items-center gap-1.5 transition-all hover:brightness-110"
                        style={{ backgroundColor: AZUL }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Cargar
                      </button>
                      <button
                        onClick={() => handleEliminar(list)}
                        disabled={deletingId === list.id}
                        className="h-9 w-9 rounded-[9px] border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 flex items-center justify-center transition-colors disabled:opacity-50"
                        title="Borrar lista"
                        aria-label="Borrar lista"
                      >
                        {deletingId === list.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
        </section>
  );
}
