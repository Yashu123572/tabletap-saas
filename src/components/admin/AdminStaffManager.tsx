import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import type { StaffRole } from '../../types/tabletap';

const ROLE_PERMISSIONS: Record<StaffRole, string> = {
  owner: 'Full restaurant access: menu, QR tables, orders, staff, sales reports & settings',
  manager: 'Manage menu, tables, live orders & reports; cannot change billing plan',
  kitchen: 'Kitchen Display System (KDS): accept, reject, prepare & mark orders ready',
  waiter: 'Floor console: view table orders, serve ready dishes, settle cash & clear tables',
};

export const AdminStaffManager: React.FC = () => {
  const { tenantStaff, addStaffMember, toggleStaffActive, updateStaffRole } = useTableTap();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('waiter');
  const [error, setError] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const result = await addStaffMember({ fullName, email, phone, role });
    if (!result.ok) {
      setError(result.message || 'Could not add staff member.');
      return;
    }
    setFullName('');
    setEmail('');
    setPhone('');
    setRole('waiter');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
          Staff & Role Permissions
        </h2>
        <p className="mt-1 text-sm text-[#5E6862]">
          Add kitchen chefs, waiters, and managers with scoped restaurant access.
        </p>
      </div>

      {/* Add Staff Form */}
      <form onSubmit={handleAdd} className="rounded-xl bg-white border border-[#E2DDD0] p-5">
        <h3 className="text-sm font-semibold text-[#1B1F1D]">Invite Team Member</h3>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            aria-label="Staff full name"
            className="min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            aria-label="Staff email"
            className="min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            aria-label="Staff phone"
            className="min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
          />
          <select
            aria-label="Staff role"
            value={role}
            onChange={(e) => setRole(e.target.value as StaffRole)}
            className="min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] bg-white focus:outline-none focus:border-[#11382B]"
          >
            <option value="kitchen">Kitchen Staff</option>
            <option value="waiter">Waiter / Floor</option>
            <option value="manager">Manager</option>
            <option value="owner">Owner</option>
          </select>
          <button
            type="submit"
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
            <span>Add Staff</span>
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-xs font-medium text-[#B91C1C]">
            {error}
          </p>
        )}
      </form>

      {/* Staff Directory */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFECE3] bg-[#FCFBF8] text-xs text-[#5E6862]">
                <th className="py-3 px-4 font-medium">Team Member</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Access Scope</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE3] text-sm">
              {tenantStaff.map((member) => (
                <tr key={member.id} className="hover:bg-[#FCFBF8]">
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-[#1B1F1D]">{member.fullName}</p>
                    <p className="text-xs text-[#5E6862]">
                      {member.email} {member.phone ? `· ${member.phone}` : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      aria-label={`Change role for ${member.fullName}`}
                      value={member.role}
                      onChange={(e) => updateStaffRole(member.id, e.target.value as StaffRole)}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border border-[#E2DDD0] bg-white"
                    >
                      <option value="owner">Owner</option>
                      <option value="manager">Manager</option>
                      <option value="kitchen">Kitchen</option>
                      <option value="waiter">Waiter</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#5E6862] max-w-xs">
                    {ROLE_PERMISSIONS[member.role]}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                    <span className={member.isActive ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                      {member.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleStaffActive(member.id)}
                      className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border border-[#E2DDD0] text-[#3E4742] hover:bg-[#F8F6F0]"
                    >
                      {member.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
