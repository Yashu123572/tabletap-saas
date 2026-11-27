import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, ExternalLink, Plus, Printer, Trash2 } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import type { RestaurantTable } from '../../types/tabletap';
import { buildTableQrUrl } from '../../utils/tenantStore';
import { ConfirmDialog } from '../ConfirmDialog';

export const AdminTableQrManager: React.FC = () => {
  const {
    activeRestaurant,
    tenantTables,
    tenantOrders,
    saveTable,
    deleteTable,
    setActiveTableNumber,
    setWorkspace,
    notify,
  } = useTableTap();

  const [tableNumber, setTableNumber] = useState('');
  const [tableLabel, setTableLabel] = useState('Main Hall');
  const [seats, setSeats] = useState('4');
  const [formError, setFormError] = useState('');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<RestaurantTable | null>(null);

  const origin = window.location.origin;

  useEffect(() => {
    let active = true;
    const generateAll = async () => {
      const next: Record<string, string> = {};
      for (const tbl of tenantTables) {
        const url = buildTableQrUrl(origin, activeRestaurant.slug, tbl.tableNumber);
        try {
          next[tbl.id] = await QRCode.toDataURL(url, {
            width: 320,
            margin: 2,
            color: {
              dark: '#11382B',
              light: '#FFFFFF',
            },
          });
        } catch {
          // Ignore individual QR errors
        }
      }
      if (active) setQrMap(next);
    };
    void generateAll();
    return () => {
      active = false;
    };
  }, [tenantTables, activeRestaurant.slug, origin]);

  const handleAddTable = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const result = saveTable({
      tableNumber,
      label: tableLabel,
      seats: Number(seats) || 4,
    });
    if (!result.ok) {
      setFormError(result.message || 'Could not add table.');
      return;
    }
    setTableNumber('');
    setTableLabel('Main Hall');
    setSeats('4');
  };

  const handleCopyLink = async (tableNum: string) => {
    const url = buildTableQrUrl(origin, activeRestaurant.slug, tableNum);
    try {
      await navigator.clipboard.writeText(url);
      notify(`Copied QR link for Table ${tableNum}`, 'success');
    } catch {
      notify(url, 'info');
    }
  };

  const handleDownloadQr = (tbl: RestaurantTable) => {
    const dataUrl = qrMap[tbl.id];
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${activeRestaurant.slug}-table-${tbl.tableNumber}-qr.png`;
    link.click();
    notify(`Downloaded QR PNG for Table ${tbl.tableNumber}`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
            Tables & Scannable QR Codes
          </h2>
          <p className="mt-1 text-sm text-[#5E6862]">
            Each table receives a unique QR link that automatically identifies the restaurant and table number.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print min-h-[40px] px-4 py-2 rounded-xl border border-[#E2DDD0] bg-white text-xs font-semibold text-[#11382B] hover:bg-[#F2F7F4] inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          <span>Print All QR Cards</span>
        </button>
      </div>

      {/* Add Table Form */}
      <form
        onSubmit={handleAddTable}
        className="no-print rounded-xl bg-white border border-[#E2DDD0] p-5"
      >
        <h3 className="text-sm font-semibold text-[#1B1F1D]">Create New Restaurant Table</h3>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="new-table-num" className="block text-xs text-[#5E6862]">
              Table Number *
            </label>
            <input
              id="new-table-num"
              type="text"
              required
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder="e.g. 7 or VIP-1"
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
            />
          </div>
          <div>
            <label htmlFor="new-table-label" className="block text-xs text-[#5E6862]">
              Area / Zone Label
            </label>
            <input
              id="new-table-label"
              type="text"
              value={tableLabel}
              onChange={(e) => setTableLabel(e.target.value)}
              placeholder="e.g. Rooftop, Courtyard"
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
            />
          </div>
          <div>
            <label htmlFor="new-table-seats" className="block text-xs text-[#5E6862]">
              Seats
            </label>
            <input
              id="new-table-seats"
              type="number"
              min="1"
              max="30"
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
              <span>Add Table & QR</span>
            </button>
          </div>
        </div>
        {formError && (
          <p role="alert" className="mt-2 text-xs font-medium text-[#B91C1C]">
            {formError}
          </p>
        )}
      </form>

      {/* QR Table Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {tenantTables.map((tbl) => {
          const activeOrderCount = tenantOrders.filter(
            (o) =>
              o.tableNumber === tbl.tableNumber &&
              ['RECEIVED', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)
          ).length;

          return (
            <article
              key={tbl.id}
              className="rounded-2xl bg-white border border-[#E2DDD0] p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-xl font-semibold text-[#1B1F1D]">
                      Table {tbl.tableNumber}
                    </h3>
                    <p className="text-xs text-[#5E6862]">
                      {tbl.label} · {tbl.seats} seats · {tbl.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete Table ${tbl.tableNumber}`}
                    onClick={() => setDeleteTarget(tbl)}
                    className="no-print w-8 h-8 rounded-lg flex items-center justify-center text-[#7A857E] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Generated Scannable QR Code */}
                <div className="mt-4 flex flex-col items-center justify-center p-4 rounded-xl bg-[#FCFBF8] border border-[#EFECE3]">
                  {qrMap[tbl.id] ? (
                    <img
                      src={qrMap[tbl.id]}
                      alt={`QR Code for ${activeRestaurant.name} Table ${tbl.tableNumber}`}
                      className="w-40 h-40 object-contain"
                    />
                  ) : (
                    <div className="w-40 h-40 bg-[#EFECE3] rounded-lg animate-pulse" />
                  )}
                  <p className="mt-2 text-[11px] font-medium text-[#11382B]">
                    Scan to order · {activeRestaurant.name}
                  </p>
                  {activeOrderCount > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-[#B45309] tabular-nums">
                      {activeOrderCount} active kitchen {activeOrderCount === 1 ? 'order' : 'orders'}
                    </p>
                  )}
                </div>
              </div>

              <div className="no-print mt-4 pt-3 border-t border-[#EFECE3] grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadQr(tbl)}
                  className="min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E2DDD0] text-xs font-semibold text-[#1B1F1D] hover:bg-[#F8F6F0] inline-flex items-center justify-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyLink(tbl.tableNumber)}
                  className="min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E2DDD0] text-xs font-semibold text-[#1B1F1D] hover:bg-[#F8F6F0] inline-flex items-center justify-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTableNumber(tbl.tableNumber);
                    setWorkspace('customer');
                  }}
                  className="min-h-[36px] px-2 py-1.5 rounded-lg bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] inline-flex items-center justify-center gap-1"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Table ${deleteTarget?.tableNumber || ''}?`}
        description="Printed QR codes pointing to this table number will no longer map to an active table."
        confirmLabel="Delete Table"
        destructive
        onConfirm={() => {
          if (deleteTarget) deleteTable(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
