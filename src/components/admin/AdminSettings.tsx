import React, { useEffect, useState } from 'react';
import { Database, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import { isSupabaseConfigured, uploadMenuImageToSupabase } from '../../lib/supabase';
import { ConfirmDialog } from '../ConfirmDialog';

export const AdminSettings: React.FC = () => {
  const {
    activeRestaurant,
    isCloudConnected,
    updateRestaurantProfile,
    updateRestaurantSettings,
    resetDemoData,
    notify,
  } = useTableTap();

  const [name, setName] = useState(activeRestaurant.name);
  const [tagline, setTagline] = useState(activeRestaurant.tagline);
  const [logoUrl, setLogoUrl] = useState(activeRestaurant.logoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [city, setCity] = useState(activeRestaurant.city);
  const [address, setAddress] = useState(activeRestaurant.address);
  const [phone, setPhone] = useState(activeRestaurant.phone);
  const [email, setEmail] = useState(activeRestaurant.email);

  const [gstPercent, setGstPercent] = useState(String(activeRestaurant.settings.gstPercent));
  const [serviceChargePercent, setServiceChargePercent] = useState(
    String(activeRestaurant.settings.serviceChargePercent)
  );
  const [acceptDineIn, setAcceptDineIn] = useState(activeRestaurant.settings.acceptDineIn);
  const [acceptTakeaway, setAcceptTakeaway] = useState(activeRestaurant.settings.acceptTakeaway);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    setName(activeRestaurant.name);
    setTagline(activeRestaurant.tagline);
    setLogoUrl(activeRestaurant.logoUrl || '');
    setCity(activeRestaurant.city);
    setAddress(activeRestaurant.address);
    setPhone(activeRestaurant.phone);
    setEmail(activeRestaurant.email);
    setGstPercent(String(activeRestaurant.settings.gstPercent));
    setServiceChargePercent(String(activeRestaurant.settings.serviceChargePercent));
    setAcceptDineIn(activeRestaurant.settings.acceptDineIn);
    setAcceptTakeaway(activeRestaurant.settings.acceptTakeaway);
  }, [activeRestaurant]);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Please select a valid image file (PNG, JPG, WebP).', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('Logo image must be smaller than 2 MB.', 'error');
      return;
    }
    if (isSupabaseConfigured) {
      setUploadingLogo(true);
      try {
        const uploaded = await uploadMenuImageToSupabase(activeRestaurant.id, file);
        if (uploaded) setLogoUrl(uploaded);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
      } finally {
        setUploadingLogo(false);
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setLogoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    updateRestaurantProfile({
      name: name.trim(),
      tagline: tagline.trim(),
      logoUrl: logoUrl.trim() || undefined,
      city: city.trim(),
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
    });
  };

  const handleSaveTaxes = (e: React.FormEvent) => {
    e.preventDefault();
    updateRestaurantSettings({
      gstPercent: Math.max(0, Math.min(28, Number(gstPercent) || 0)),
      serviceChargePercent: Math.max(0, Math.min(20, Number(serviceChargePercent) || 0)),
      acceptDineIn,
      acceptTakeaway,
    });
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
          Restaurant Settings & Integrations
        </h2>
        <p className="mt-1 text-sm text-[#5E6862]">
          Configure profile details, tax rates, payment readiness, and free-tier Supabase cloud sync.
        </p>
      </div>

      {/* Restaurant Profile & Branding */}
      <form onSubmit={handleSaveProfile} className="rounded-xl bg-white border border-[#E2DDD0] p-6 space-y-5">
        <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
          Restaurant Profile & Branding
        </h3>

        {/* Restaurant Logo Uploader */}
        <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-[#EFECE3]">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={`${name || 'Restaurant'} logo preview`}
              className="w-16 h-16 rounded-xl object-cover border border-[#E2DDD0] bg-[#FCFBF8]"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-[#11382B] text-[#C5F277] font-editorial text-xl font-bold flex items-center justify-center">
              {(name || 'TT')
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('')}
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#1B1F1D]">Restaurant Logo</p>
            <p className="text-xs text-[#5E6862]">
              Displayed at the top of your Customer QR Digital Menu.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2DDD0] bg-[#FCFBF8] text-xs font-semibold text-[#11382B] hover:bg-[#F2F7F4] inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileChange}
                  className="sr-only"
                />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl('')}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2DDD0] text-xs font-medium text-[#5E6862] hover:text-[#B91C1C] inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-[#1B1F1D]">
              Restaurant Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0]"
            />
          </div>
          <div>
            <label htmlFor="prof-city" className="block text-xs font-semibold text-[#1B1F1D]">
              City
            </label>
            <input
              id="prof-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prof-tagline" className="block text-xs font-semibold text-[#1B1F1D]">
              Short Description / Tagline
            </label>
            <input
              id="prof-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prof-address" className="block text-xs font-semibold text-[#1B1F1D]">
              Street Address
            </label>
            <input
              id="prof-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0]"
            />
          </div>
          <div>
            <label htmlFor="prof-phone" className="block text-xs font-semibold text-[#1B1F1D]">
              Contact Phone
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0]"
            />
          </div>
          <div>
            <label htmlFor="prof-email" className="block text-xs font-semibold text-[#1B1F1D]">
              Owner Email
            </label>
            <input
              id="prof-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0]"
            />
          </div>
        </div>
        <div className="pt-2">
          <button
            type="submit"
            className="min-h-[40px] px-5 py-2 rounded-lg bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B]"
          >
            Save Profile
          </button>
        </div>
      </form>

      {/* Taxes & Order Channels */}
      <form onSubmit={handleSaveTaxes} className="rounded-xl bg-white border border-[#E2DDD0] p-6 space-y-4">
        <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
          Taxes, Charges & Order Channels
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-gst" className="block text-xs font-semibold text-[#1B1F1D]">
              GST Rate (%)
            </label>
            <input
              id="set-gst"
              type="number"
              min="0"
              max="28"
              step="0.5"
              value={gstPercent}
              onChange={(e) => setGstPercent(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg border border-[#E2DDD0]"
            />
          </div>
          <div>
            <label htmlFor="set-service" className="block text-xs font-semibold text-[#1B1F1D]">
              Service Charge (%)
            </label>
            <input
              id="set-service"
              type="number"
              min="0"
              max="20"
              step="0.5"
              value={serviceChargePercent}
              onChange={(e) => setServiceChargePercent(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg border border-[#E2DDD0]"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-[#1B1F1D] cursor-pointer">
            <input
              type="checkbox"
              checked={acceptDineIn}
              onChange={(e) => setAcceptDineIn(e.target.checked)}
              className="accent-[#11382B] w-4 h-4"
            />
            <span>Accept Dine-in QR Orders</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-[#1B1F1D] cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTakeaway}
              onChange={(e) => setAcceptTakeaway(e.target.checked)}
              className="accent-[#11382B] w-4 h-4"
            />
            <span>Accept Takeaway Pickup Orders</span>
          </label>
        </div>
        <div className="pt-2">
          <button
            type="submit"
            className="min-h-[40px] px-5 py-2 rounded-lg bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B]"
          >
            Save Tax & Charge Rules
          </button>
        </div>
      </form>

      {/* Payments & WhatsApp Architecture Readiness (Honest Status) */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#11382B]" aria-hidden="true" />
          <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
            Payments & WhatsApp Architecture Status
          </h3>
        </div>
        <p className="text-sm text-[#5E6862]">
          No payment or messaging credentials are hardcoded. Cash settlement works out of the box; online gateways remain disabled until your verified server keys are added.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#F2F7F4] border border-[#CBE0D5]">
            <p className="text-xs font-bold text-[#11382B] uppercase tracking-wide">Active Now</p>
            <p className="mt-1 font-semibold text-sm text-[#1B1F1D]">Cash / Manual Billing</p>
            <p className="mt-1 text-xs text-[#5E6862]">
              Waiters and admins track pending vs paid bills and generate digital order summaries.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#FCFBF8] border border-[#E2DDD0]">
            <p className="text-xs font-bold text-[#7A857E] uppercase tracking-wide">
              Not Configured Yet
            </p>
            <p className="mt-1 font-semibold text-sm text-[#1B1F1D]">UPI & Payment Gateway</p>
            <p className="mt-1 text-xs text-[#5E6862]">
              Ready for Razorpay / Cashfree server-side webhooks via <code className="font-mono">RAZORPAY_KEY_ID</code> & secret.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#FCFBF8] border border-[#E2DDD0]">
            <p className="text-xs font-bold text-[#7A857E] uppercase tracking-wide">
              Not Configured Yet
            </p>
            <p className="mt-1 font-semibold text-sm text-[#1B1F1D]">WhatsApp Notifications</p>
            <p className="mt-1 text-xs text-[#5E6862]">
              Schema stores guest phone numbers for future Meta WhatsApp Cloud API confirmations & receipts.
            </p>
          </div>
        </div>
      </section>

      {/* Supabase Free-Tier Setup Guide */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-[#11382B]" aria-hidden="true" />
            <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
              Supabase Cloud Database ({isCloudConnected ? 'Connected' : 'Demo Mode — Local Only'})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#E2DDD0] text-xs font-semibold text-[#3E4742] hover:bg-[#F8F6F0] inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Demo Data</span>
          </button>
        </div>

        <ol className="list-decimal list-inside space-y-2 text-sm text-[#3E4742] leading-relaxed">
          <li>
            Create a free project at <span className="font-semibold">supabase.com</span> (₹0 Free Tier includes Postgres, Auth, Realtime, and 1GB Storage).
          </li>
          <li>
            Open <span className="font-semibold">SQL Editor</span> in Supabase and run the complete migration file located at{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1.5 py-0.5 rounded">supabase/schema.sql</code>{' '}
            (creates all 13 tables, Row Level Security policies, atomic RPCs{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1 py-0.5 rounded">create_restaurant_workspace</code>,{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1 py-0.5 rounded">place_public_order</code>,{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1 py-0.5 rounded">get_order_by_token</code>, Live Menu + Order Realtime publication, and image storage bucket).
          </li>
          <li>
            Copy your <code className="font-mono text-xs bg-[#F8F6F0] px-1.5 py-0.5 rounded">Project URL</code> and{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1.5 py-0.5 rounded">anon public key</code> from Project Settings → API into{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono text-xs bg-[#F8F6F0] px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code>. Never expose the service-role key in frontend code.
          </li>
        </ol>
      </section>

      <ConfirmDialog
        open={resetOpen}
        title="Restore Default Demo Data?"
        description="This clears local browser changes and restores the two sample restaurants (Varanasi & Ghazipur) with fresh orders."
        confirmLabel="Restore Demo Data"
        destructive
        onConfirm={() => {
          resetDemoData();
          setResetOpen(false);
        }}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
};
