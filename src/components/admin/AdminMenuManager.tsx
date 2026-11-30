import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import type { ItemAddon, ItemVariant, MenuItem } from '../../types/tabletap';
import { formatInr } from '../../utils/orderMath';
import { DISH_IMAGES } from '../../utils/tenantStore';
import { isSupabaseConfigured, uploadMenuImageToSupabase } from '../../lib/supabase';
import { ConfirmDialog } from '../ConfirmDialog';
import { DishImage } from '../DishImage';

const PRESET_PHOTOS = [
  { label: 'Starters', url: DISH_IMAGES.starters },
  { label: 'Main Curry', url: DISH_IMAGES.mains },
  { label: 'Indian Breads', url: DISH_IMAGES.breads },
  { label: 'Dum Biryani', url: DISH_IMAGES.biryani },
  { label: 'Beverages', url: DISH_IMAGES.beverages },
  { label: 'Desserts', url: DISH_IMAGES.desserts },
];

export const AdminMenuManager: React.FC = () => {
  const {
    activeRestaurant,
    isCloudConnected,
    tenantCategories,
    tenantMenuItems,
    saveMenuItem,
    quickUpdateMenuItemPrice,
    deleteMenuItem,
    toggleMenuItemAvailability,
    addCategory,
    deleteCategory,
    notify,
  } = useTableTap();

  const currency = activeRestaurant.settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [newCategoryName, setNewCategoryName] = useState('');

  // Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('220');
  const [prepTimeMins, setPrepTimeMins] = useState('15');
  const [description, setDescription] = useState('');
  const [isVeg, setIsVeg] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);
  const [imageUrl, setImageUrl] = useState<string>(DISH_IMAGES.mains);
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [addons, setAddons] = useState<ItemAddon[]>([]);
  const [formError, setFormError] = useState('');
  const [uploading, setUploading] = useState(false);

  // Delete confirmation & inline price editing
  const [deleteTarget, setDeleteTarget] = useState<MenuItem | null>(null);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [inlinePriceValue, setInlinePriceValue] = useState<string>('');

  const startInlinePriceEdit = (item: MenuItem) => {
    setEditingPriceId(item.id);
    setInlinePriceValue(String(item.price));
  };

  const commitInlinePrice = (item: MenuItem) => {
    const parsed = Number(inlinePriceValue);
    if (Number.isNaN(parsed) || parsed < 0) {
      notify('Enter a valid non-negative price.', 'error');
      return;
    }
    quickUpdateMenuItemPrice(item.id, parsed);
    setEditingPriceId(null);
  };

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of tenantCategories) map.set(c.id, c.name);
    return map;
  }, [tenantCategories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenantMenuItems.filter((item) => {
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) return false;
      if (q && !`${item.name} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tenantMenuItems, categoryFilter, search]);

  const openAddModal = () => {
    setEditingId(undefined);
    setName('');
    setCategoryId(tenantCategories[0]?.id || '');
    setPrice('220');
    setPrepTimeMins('15');
    setDescription('');
    setIsVeg(true);
    setIsAvailable(true);
    setImageUrl(DISH_IMAGES.mains);
    setVariants([{ id: `v-${Date.now()}`, name: 'Regular', priceDelta: 0, isDefault: true }]);
    setAddons([]);
    setFormError('');
    setEditorOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditingId(item.id);
    setName(item.name);
    setCategoryId(item.categoryId);
    setPrice(String(item.price));
    setPrepTimeMins(String(item.prepTimeMins));
    setDescription(item.description);
    setIsVeg(item.isVeg);
    setIsAvailable(item.isAvailable);
    setImageUrl(item.imageUrl);
    setVariants(item.variants.length > 0 ? [...item.variants] : []);
    setAddons(item.addons.length > 0 ? [...item.addons] : []);
    setFormError('');
    setEditorOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Image must be smaller than 2 MB.');
      return;
    }

    if (isSupabaseConfigured) {
      setUploading(true);
      try {
        const uploadedUrl = await uploadMenuImageToSupabase(activeRestaurant.id, file);
        if (uploadedUrl) setImageUrl(uploadedUrl);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Upload failed.');
      } finally {
        setUploading(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitItem = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const numPrice = Number(price);
    const numPrep = Number(prepTimeMins);
    if (!name.trim()) {
      setFormError('Dish name is required.');
      return;
    }
    if (!categoryId) {
      setFormError('Please select a category.');
      return;
    }
    if (Number.isNaN(numPrice) || numPrice < 0) {
      setFormError('Enter a valid non-negative price.');
      return;
    }

    saveMenuItem({
      id: editingId,
      categoryId,
      name: name.trim(),
      description: description.trim(),
      price: numPrice,
      prepTimeMins: Number.isNaN(numPrep) || numPrep < 1 ? 15 : Math.round(numPrep),
      isVeg,
      isAvailable,
      imageUrl,
      variants: variants.filter((v) => v.name.trim()),
      addons: addons.filter((a) => a.name.trim()),
    });
    setEditorOpen(false);
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) {
      notify('Enter a category name first.', 'error');
      return;
    }
    addCategory(newCategoryName);
    setNewCategoryName('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
            Menu Management
          </h2>
          <p className="mt-1 text-sm text-[#5E6862]">
            Tap any price to update it instantly — changes reflect live on the Customer QR Menu ({isCloudConnected ? 'Supabase Realtime' : 'Live Sync'}).
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
          <span>Add Food Item</span>
        </button>
      </div>

      {/* Category Management Strip */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-[#11382B] text-white border-[#11382B]'
                  : 'bg-[#FCFBF8] text-[#3E4742] border-[#E2DDD0]'
              }`}
            >
              All ({tenantMenuItems.length})
            </button>
            {tenantCategories.map((cat) => (
              <div key={cat.id} className="inline-flex items-center rounded-lg border border-[#E2DDD0] bg-[#FCFBF8] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-[#11382B] text-white'
                      : 'text-[#3E4742] hover:bg-[#F8F6F0]'
                  }`}
                >
                  {cat.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete category ${cat.name}`}
                  onClick={() => deleteCategory(cat.id)}
                  className="px-2 py-1.5 text-[#7A857E] hover:text-[#B91C1C] border-l border-[#E2DDD0]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateCategory} className="flex items-center gap-2">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="New category..."
              aria-label="New category name"
              className="min-h-[36px] px-3 py-1.5 text-xs rounded-lg border border-[#E2DDD0] bg-[#FCFBF8] focus:outline-none focus:border-[#11382B]"
            />
            <button
              type="submit"
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#F2F7F4] text-[#11382B] hover:bg-[#E5EFEA] whitespace-nowrap"
            >
              Add Category
            </button>
          </form>
        </div>
      </section>

      {/* Search & Menu Items Table */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] overflow-hidden">
        <div className="p-4 border-b border-[#EFECE3] flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#7A857E] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes..."
              aria-label="Search menu items in admin"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
            />
          </div>
          <span className="text-xs text-[#5E6862] tabular-nums">
            Showing {filteredItems.length} of {tenantMenuItems.length} items
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFECE3] bg-[#FCFBF8] text-xs text-[#5E6862]">
                <th className="py-3 px-4 font-medium">Dish</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Diet & Options</th>
                <th className="py-3 px-4 font-medium text-right">Price</th>
                <th className="py-3 px-4 font-medium">Availability</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE3] text-sm">
              {filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-[#FCFBF8]">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <DishImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-12 h-10 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1B1F1D]">{item.name}</p>
                        <p className="text-xs text-[#5E6862] line-clamp-1 max-w-xs">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#3E4742] whitespace-nowrap">
                    {categoryMap.get(item.categoryId) || 'Uncategorized'}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#5E6862] whitespace-nowrap">
                    <span className={item.isVeg ? 'text-[#15803D] font-semibold' : 'text-[#B91C1C] font-semibold'}>
                      {item.isVeg ? 'Veg' : 'Non-Veg'}
                    </span>
                    {' · '}
                    <span className="tabular-nums">
                      {item.variants.length} var / {item.addons.length} add-on
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {editingPriceId === item.id ? (
                      <div className="inline-flex items-center justify-end gap-1">
                        <span className="text-xs font-mono text-[#5E6862]">{currency}</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          autoFocus
                          aria-label={`New price for ${item.name}`}
                          value={inlinePriceValue}
                          onChange={(e) => setInlinePriceValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitInlinePrice(item);
                            } else if (e.key === 'Escape') {
                              setEditingPriceId(null);
                            }
                          }}
                          className="w-20 min-h-[34px] px-2 py-1 text-right font-mono text-sm font-semibold rounded-lg border border-[#11382B] bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`Save price for ${item.name}`}
                          onClick={() => commitInlinePrice(item)}
                          className="w-8 h-8 rounded-lg bg-[#11382B] text-[#C5F277] inline-flex items-center justify-center hover:bg-[#0A241B]"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel price edit"
                          onClick={() => setEditingPriceId(null)}
                          className="w-8 h-8 rounded-lg border border-[#E2DDD0] text-[#5E6862] inline-flex items-center justify-center hover:bg-[#F8F6F0]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startInlinePriceEdit(item)}
                        aria-label={`Quick edit price for ${item.name} (${formatInr(item.price, currency)})`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono font-semibold text-[#11382B] tabular-nums hover:bg-[#F2F7F4] border border-transparent hover:border-[#CBE0D5] transition-colors"
                      >
                        <span>{formatInr(item.price, currency)}</span>
                        <Pencil className="w-3 h-3 text-[#5E6862]" aria-hidden="true" />
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleMenuItemAvailability(item.id)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                        item.isAvailable
                          ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                          : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      }`}
                    >
                      {item.isAvailable ? 'Available' : 'Unavailable'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit ${item.name}`}
                        onClick={() => openEditModal(item)}
                        className="w-9 h-9 rounded-lg border border-[#E2DDD0] inline-flex items-center justify-center text-[#3E4742] hover:text-[#11382B] hover:bg-[#F2F7F4]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.name}`}
                        onClick={() => setDeleteTarget(item)}
                        className="w-9 h-9 rounded-lg border border-[#E2DDD0] inline-flex items-center justify-center text-[#3E4742] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Food Item Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dish-editor-title"
        >
          <form
            onSubmit={handleSubmitItem}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#E2DDD0] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EFECE3]">
              <h3 id="dish-editor-title" className="font-editorial text-xl font-semibold text-[#1B1F1D]">
                {editingId ? 'Edit Menu Item' : 'Add New Food Item'}
              </h3>
              <button
                type="button"
                aria-label="Close editor"
                onClick={() => setEditorOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F8F6F0]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="dish-name" className="block text-xs font-semibold text-[#1B1F1D]">
                  Dish Name *
                </label>
                <input
                  id="dish-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Banarasi Dum Aloo"
                  className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                />
              </div>

              <div>
                <label htmlFor="dish-category" className="block text-xs font-semibold text-[#1B1F1D]">
                  Category *
                </label>
                <select
                  id="dish-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] bg-white focus:outline-none focus:border-[#11382B]"
                >
                  {tenantCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="dish-price" className="block text-xs font-semibold text-[#1B1F1D]">
                  Base Price ({currency}) *
                </label>
                <input
                  id="dish-price"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm font-mono rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                />
              </div>

              <div>
                <label htmlFor="dish-prep" className="block text-xs font-semibold text-[#1B1F1D]">
                  Prep Time (minutes)
                </label>
                <input
                  id="dish-prep"
                  type="number"
                  min="1"
                  max="120"
                  value={prepTimeMins}
                  onChange={(e) => setPrepTimeMins(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm font-mono rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="dish-desc" className="block text-xs font-semibold text-[#1B1F1D]">
                Description
              </label>
              <textarea
                id="dish-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Highlight ingredients, spices, and serving style..."
                className="mt-1 w-full px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
              />
            </div>

            {/* Diet & Availability */}
            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-[#1B1F1D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isVeg}
                  onChange={(e) => setIsVeg(e.target.checked)}
                  className="accent-[#11382B] w-4 h-4"
                />
                <span>Vegetarian Dish</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-[#1B1F1D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="accent-[#11382B] w-4 h-4"
                />
                <span>Available for Ordering</span>
              </label>
            </div>

            {/* Food Photo Upload / Preset Picker */}
            <div className="space-y-2.5 pt-2 border-t border-[#EFECE3]">
              <p className="text-xs font-semibold text-[#1B1F1D]">Dish Photography</p>
              <div className="flex flex-wrap items-center gap-3">
                <DishImage src={imageUrl} alt="Dish preview" className="w-20 h-15 rounded-lg" />
                <label className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[#E2DDD0] bg-[#FCFBF8] text-xs font-semibold text-[#11382B] hover:bg-[#F2F7F4] inline-flex items-center gap-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageFileChange}
                    className="sr-only"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRESET_PHOTOS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setImageUrl(preset.url)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                        imageUrl === preset.url
                          ? 'border-[#11382B] bg-[#F2F7F4] text-[#11382B]'
                          : 'border-[#E2DDD0] text-[#5E6862]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Variants & Add-ons Builders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EFECE3]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1B1F1D]">Portion Variants</span>
                  <button
                    type="button"
                    onClick={() =>
                      setVariants((prev) => [
                        ...prev,
                        { id: `v-${Date.now()}`, name: '', priceDelta: 0 },
                      ])
                    }
                    className="text-xs font-semibold text-[#11382B] hover:underline"
                  >
                    + Add Variant
                  </button>
                </div>
                {variants.map((v, idx) => (
                  <div key={v.id} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={v.name}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="e.g. Full"
                      className="flex-1 min-h-[36px] px-2.5 text-xs rounded-lg border border-[#E2DDD0]"
                    />
                    <input
                      type="number"
                      value={v.priceDelta}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, priceDelta: Number(e.target.value) || 0 } : item
                          )
                        )
                      }
                      placeholder="+₹"
                      className="w-20 min-h-[36px] px-2 text-xs font-mono rounded-lg border border-[#E2DDD0]"
                    />
                    <button
                      type="button"
                      aria-label="Remove variant"
                      onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-[#7A857E] hover:text-[#B91C1C]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1B1F1D]">Optional Add-ons</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddons((prev) => [
                        ...prev,
                        { id: `a-${Date.now()}`, name: '', price: 30 },
                      ])
                    }
                    className="text-xs font-semibold text-[#11382B] hover:underline"
                  >
                    + Add Add-on
                  </button>
                </div>
                {addons.map((a, idx) => (
                  <div key={a.id} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={a.name}
                      onChange={(e) =>
                        setAddons((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="e.g. Extra Cheese"
                      className="flex-1 min-h-[36px] px-2.5 text-xs rounded-lg border border-[#E2DDD0]"
                    />
                    <input
                      type="number"
                      min="0"
                      value={a.price}
                      onChange={(e) =>
                        setAddons((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, price: Math.max(0, Number(e.target.value) || 0) } : item
                          )
                        )
                      }
                      placeholder="₹"
                      className="w-20 min-h-[36px] px-2 text-xs font-mono rounded-lg border border-[#E2DDD0]"
                    />
                    <button
                      type="button"
                      aria-label="Remove add-on"
                      onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-[#7A857E] hover:text-[#B91C1C]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {formError}
              </p>
            )}

            <div className="pt-4 border-t border-[#EFECE3] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg bg-[#F8F6F0] text-[#3E4742] hover:bg-[#EFECE3]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 text-sm font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B]"
              >
                {editingId ? 'Save Changes' : 'Add to Menu'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name || ''}"?`}
        description="This dish will be removed from your customer QR menu immediately."
        confirmLabel="Delete Item"
        destructive
        onConfirm={() => {
          if (deleteTarget) deleteMenuItem(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
