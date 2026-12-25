import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Download,
  Wallet,
  Pencil,
  Trash2,
  AlertTriangle,
  Search,
  Settings2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import { authFetch } from '../lib/firebase.ts';
import type {
  CurrencyCode,
  ExpenseCategory,
  Transaction,
  UserSettings,
} from '../types/index.ts';
import {
  currentMonthISO,
  downloadFile,
  formatCurrency,
  formatReadableDate,
  todayISO,
  transactionsToCSV,
} from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

const PAYMENT_METHODS = ['UPI', 'Cash', 'Debit Card', 'Credit Card', 'Net Banking', 'Wallet'];
const CHART_COLORS = ['#746194', '#B86F7D', '#5C7D6C', '#6E7FA0', '#B28A5B', '#8C84A8', '#9D7B96', '#7B9B8C'];

const BALANCE_CARTOONS = {
  female: {
    broke: '/src/assets/images/expense_broke_female_1798198308905.jpg',
    middle: '/src/assets/images/expense_middle_female_1798198309381.jpg',
    rich: '/src/assets/images/expense_rich_female_1798198308749.jpg',
  },
  male: {
    broke: '/src/assets/images/expense_broke_male_1798198308820.jpg',
    middle: '/src/assets/images/expense_middle_male_1798198307973.jpg',
    rich: '/src/assets/images/expense_rich_male_1798198309316.jpg',
  },
} as const;

export function ExpensesPage({
  settings,
  onUpdateSettings,
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [month, setMonth] = useState(currentMonthISO());
  const [allTx, setAllTx] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');

  const [txModal, setTxModal] = useState(false);
  const [budgetModal, setBudgetModal] = useState(false);
  const [catModal, setCatModal] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  const [form, setForm] = useState({
    type: 'expense' as 'income' | 'expense',
    amount: '',
    date: todayISO(),
    categoryName: 'Food',
    paymentMethod: 'UPI',
    description: '',
  });
  const [newBudget, setNewBudget] = useState(String(settings.monthlyBudget || 25000));
  const [newCat, setNewCat] = useState({ name: '', type: 'expense' as 'expense' | 'income', color: '#746194' });

  const currency: CurrencyCode = settings.currency || 'INR';

  const loadData = async () => {
    setLoading(true);
    try {
      const [txRes, catRes] = await Promise.all([
        authFetch('/api/transactions'),
        authFetch('/api/expense-categories'),
      ]);
      const txJson = await txRes.json();
      const catJson = await catRes.json();
      setAllTx(txJson.transactions || []);
      setCategories(catJson.categories || []);
    } catch {
      onNotify('error', 'Unable to load expense records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (autoOpenCreate) {
      openNew();
      onClearAutoOpen?.();
    }
  }, [autoOpenCreate]);

  const openNew = () => {
    setEditing(null);
    setForm({
      type: 'expense',
      amount: '',
      date: todayISO(),
      categoryName: categories.find((c) => c.type === 'expense')?.name || 'Food',
      paymentMethod: 'UPI',
      description: '',
    });
    setTxModal(true);
  };

  const openEdit = (t: Transaction) => {
    setEditing(t);
    setForm({
      type: t.type,
      amount: String(t.amount),
      date: t.date,
      categoryName: t.categoryName,
      paymentMethod: t.paymentMethod,
      description: t.description || '',
    });
    setTxModal(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      onNotify('error', 'Please enter a valid positive amount.');
      return;
    }
    try {
      const url = editing ? `/api/transactions/${editing.id}` : '/api/transactions';
      const res = await authFetch(url, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify({ ...form, amount, currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save transaction.');
      setTxModal(false);
      onNotify('success', editing ? 'Transaction updated.' : 'Transaction added.');
      loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save transaction.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/transactions/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify('success', 'Transaction deleted.');
      loadData();
    } catch {
      onNotify('error', 'Unable to delete transaction.');
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitAmount = Number(newBudget);
    if (!Number.isFinite(limitAmount) || limitAmount <= 0) {
      onNotify('error', 'Please enter a valid budget amount.');
      return;
    }
    try {
      await authFetch('/api/budgets', {
        method: 'POST',
        body: JSON.stringify({ month, categoryName: 'Overall', limitAmount, alertThreshold: 80 }),
      });
      await onUpdateSettings({ monthlyBudget: limitAmount });
      setBudgetModal(false);
      onNotify('success', 'Monthly budget updated.');
    } catch {
      onNotify('error', 'Unable to update budget.');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCat.name.trim()) return;
    try {
      const res = await authFetch('/api/expense-categories', {
        method: 'POST',
        body: JSON.stringify(newCat),
      });
      if (!res.ok) throw new Error('Category already exists.');
      setNewCat({ name: '', type: 'expense', color: '#746194' });
      onNotify('success', 'Custom category added.');
      loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not add category.');
    }
  };

  const monthTx = useMemo(() => allTx.filter((t) => t.date.startsWith(month)), [allTx, month]);

  const filteredTx = useMemo(() => {
    return monthTx.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (categoryFilter && t.categoryName !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          (t.description || '').toLowerCase().includes(q) ||
          t.categoryName.toLowerCase().includes(q) ||
          t.paymentMethod.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [monthTx, typeFilter, categoryFilter, search]);

  const stats = useMemo(() => {
    const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return { income, expense, balance: income - expense };
  }, [monthTx]);

  const budgetLimit = settings.monthlyBudget || 0;
  const budgetPct = budgetLimit > 0 ? Math.round((stats.expense / budgetLimit) * 100) : 0;
  const avatarGender: 'female' | 'male' = settings.avatarGender === 'male' ? 'male' : 'female';
  const wealthTier: 'broke' | 'middle' | 'rich' =
    stats.balance >= 10000 ? 'rich' : stats.balance > 0 ? 'middle' : 'broke';
  const wealthMeta = {
    broke: {
      title: stats.balance < 0 ? 'Running in Debt' : 'Empty Pockets',
      subtitle: 'No money left this month — time to tighten spending or add income.',
      accent: 'text-[var(--accent-blush)]',
      tierLabel: 'No money',
    },
    middle: {
      title: 'Steady & Balanced',
      subtitle: 'Comfortable everyday middle-class range. Keep building toward 10,000!',
      accent: 'text-[var(--accent-lavender)]',
      tierLabel: 'Middle range',
    },
    rich: {
      title: 'Feeling Rich!',
      subtitle: 'Your remaining balance hit 10,000 or more — great money discipline.',
      accent: 'text-[var(--accent-sage)]',
      tierLabel: '10,000+ Club',
    },
  }[wealthTier];
  const balanceCartoonUrl = BALANCE_CARTOONS[avatarGender][wealthTier];

  const handleGenderChange = async (gender: 'female' | 'male') => {
    try {
      await onUpdateSettings({ avatarGender: gender });
    } catch {
      onNotify('error', 'Unable to save character preference.');
    }
  };

  const categoryChart = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of monthTx.filter((x) => x.type === 'expense')) {
      map[t.categoryName] = (map[t.categoryName] || 0) + t.amount;
    }
    return Object.entries(map)
      .map(([name, value], i) => ({
        name,
        value,
        color: categories.find((c) => c.name === name)?.color || CHART_COLORS[i % CHART_COLORS.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [monthTx, categories]);

  const monthlyTrend = useMemo(() => {
    const map: Record<string, { month: string; income: number; expense: number; savings: number }> = {};
    for (const t of allTx) {
      const m = t.date.slice(0, 7);
      if (!map[m]) map[m] = { month: m, income: 0, expense: 0, savings: 0 };
      if (t.type === 'income') map[m].income += t.amount;
      else map[m].expense += t.amount;
    }
    return Object.values(map)
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6)
      .map((row) => ({ ...row, savings: row.income - row.expense }));
  }, [allTx]);

  const exportCSV = () => {
    downloadFile(transactionsToCSV(filteredTx), `my-chronicle-expenses-${month}.csv`, 'text/csv;charset=utf-8;');
    onNotify('success', 'Expense report downloaded.');
  };

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Personal Expense Tracker"
        subtitle="Track income, daily spending, budgets, and savings trends."
        action={
          <>
            <button
              type="button"
              onClick={() => setCatModal(true)}
              className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" /> Categories
            </button>
            <button
              type="button"
              onClick={exportCSV}
              className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={openNew}
              className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Add Transaction
            </button>
          </>
        }
      />

      {budgetLimit > 0 && budgetPct >= 80 && (
        <div
          className={`flex items-center justify-between gap-4 px-5 py-3.5 rounded-xl border text-sm ${
            budgetPct >= 100
              ? 'bg-[#FDF2F3] dark:bg-[#2F1D21] border-[#EBC6CC] dark:border-[#63363F] text-[#8D3441] dark:text-[#F0BAC2]'
              : 'bg-[#FCF6EE] dark:bg-[#2D251A] border-[#E9D3B4] dark:border-[#614E32] text-[#7D5322] dark:text-[#E6C596]'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {budgetPct >= 100
                ? `You have exceeded your monthly budget (${budgetPct}% used).`
                : `You are approaching your monthly budget (${budgetPct}% used).`}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setNewBudget(String(budgetLimit));
              setBudgetModal(true);
            }}
            className="text-xs font-semibold underline shrink-0"
          >
            Adjust budget
          </button>
        </div>
      )}

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Total Income</p>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--accent-sage)] mt-1">
            {formatCurrency(stats.income, currency)}
          </p>
          <p className="text-xs text-[var(--ink-muted)] mt-1.5">{month}</p>
        </div>

        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Total Expenses</p>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--accent-blush)] mt-1">
            {formatCurrency(stats.expense, currency)}
          </p>
          <p className="text-xs text-[var(--ink-muted)] mt-1.5">{monthTx.filter((t) => t.type === 'expense').length} entries</p>
        </div>

        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Remaining Balance</p>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
            {formatCurrency(stats.balance, currency)}
          </p>
          <p className="text-xs text-[var(--ink-muted)] mt-1.5">Income minus spending</p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--ink-muted)]">Monthly Budget</p>
            <button
              type="button"
              onClick={() => {
                setNewBudget(String(budgetLimit));
                setBudgetModal(true);
              }}
              className="text-[11px] font-medium text-[var(--accent-lavender)] hover:underline"
            >
              Edit
            </button>
          </div>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
            {budgetPct}%
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className={`h-full rounded-full ${
                budgetPct >= 100
                  ? 'bg-[#B4535E]'
                  : budgetPct >= 80
                  ? 'bg-[#C48B45]'
                  : 'bg-[var(--accent-lavender)]'
              }`}
              style={{ width: `${Math.min(100, budgetPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Balance Status Cartoon */}
      <section className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6">
        <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[#FAF7F4] shrink-0">
          <img
            src={balanceCartoonUrl}
            alt={`${wealthMeta.title} (${avatarGender})`}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
          <p className={`text-xs font-semibold uppercase tracking-wide ${wealthMeta.accent}`}>
            {wealthMeta.tierLabel}
          </p>
          <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] leading-tight">
            {wealthMeta.title}
          </h3>
          <p className="text-sm text-[var(--ink-secondary)] max-w-xl leading-relaxed">
            {wealthMeta.subtitle}
          </p>
          <p className="text-xs text-[var(--ink-muted)] font-mono tabular-nums pt-0.5">
            Balance: {formatCurrency(stats.balance, currency)} · {month}
          </p>
        </div>

        <div className="flex flex-col items-center sm:items-end gap-2 shrink-0">
          <span className="text-[11px] text-[var(--ink-muted)]">Character</span>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
            {(['female', 'male'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => handleGenderChange(g)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                  avatarGender === g
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Charts */}
      {allTx.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 surface-card p-6">
            <h3 className="font-display text-xl font-semibold mb-4">Category Spending</h3>
            {categoryChart.length === 0 ? (
              <p className="py-16 text-center text-xs text-[var(--ink-muted)]">No expenses this month.</p>
            ) : (
              <>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryChart} dataKey="value" nameKey="name" innerRadius={48} outerRadius={74} paddingAngle={2}>
                        {categoryChart.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 space-y-1.5 text-xs">
                  {categoryChart.slice(0, 6).map((c) => (
                    <div key={c.name} className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-[var(--ink-secondary)]">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: c.color }} />
                        {c.name}
                      </span>
                      <span className="font-mono tabular-nums">{formatCurrency(c.value, currency)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="lg:col-span-7 surface-card p-6 space-y-6">
            <div>
              <h3 className="font-display text-xl font-semibold mb-3">Income vs Expenses</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyTrend}>
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#786c68' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#786c68' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
                    <Bar dataKey="income" name="Income" fill="#5C7D6C" radius={[5, 5, 0, 0]} />
                    <Bar dataKey="expense" name="Expense" fill="#B86F7D" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="pt-4 border-t border-[var(--border-hairline)]">
              <h3 className="font-display text-lg font-semibold mb-2">Savings Trend</h3>
              <div className="h-32">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyTrend}>
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#786c68' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
                    <Line type="monotone" dataKey="savings" name="Net Savings" stroke="#746194" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="input-field px-3 py-2 text-sm tabular-nums"
        />

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
          {(['all', 'expense', 'income'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize ${
                typeFilter === t
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="input-field px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {[...new Set(categories.map((c) => c.name))].map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description, payment method..."
            className="input-field w-full pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <SkeletonRows count={5} />
      ) : filteredTx.length === 0 ? (
        <EmptyState
          icon={<Wallet className="w-5 h-5" />}
          title="No transactions recorded"
          description="Add your daily expenses or income to track your monthly balance and budget effortlessly."
          actionLabel="Add First Transaction"
          onAction={openNew}
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-left text-xs text-[var(--ink-muted)]">
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 font-medium">Category</th>
                <th className="px-5 py-3 font-medium">Description</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium text-right">Amount</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredTx.map((t) => (
                <tr key={t.id} className="hover:bg-[var(--bg-subtle)]/45 transition-colors">
                  <td className="px-5 py-3.5 whitespace-nowrap font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                    {formatReadableDate(t.date)}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-[var(--ink-primary)] font-medium">
                    {t.categoryName}
                  </td>
                  <td className="px-5 py-3.5 text-[var(--ink-secondary)] max-w-xs truncate">
                    {t.description || '—'}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-xs text-[var(--ink-muted)]">
                    {t.paymentMethod}
                  </td>
                  <td
                    className={`px-5 py-3.5 whitespace-nowrap text-right font-mono tabular-nums font-medium ${
                      t.type === 'income' ? 'text-[var(--accent-sage)]' : 'text-[var(--accent-blush)]'
                    }`}
                  >
                    {t.type === 'income' ? '+' : '-'}
                    {formatCurrency(t.amount, t.currency || currency)}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                        aria-label="Edit transaction"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(t)}
                        className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[#B4535E] hover:bg-[var(--bg-blush)]"
                        aria-label="Delete transaction"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Transaction Modal */}
      <Modal
        open={txModal}
        onClose={() => setTxModal(false)}
        title={editing ? 'Edit Transaction' : 'Add Transaction'}
      >
        <form onSubmit={handleSaveTx} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-subtle)]">
            {(['expense', 'income'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => {
                  const first = categories.find((c) => c.type === tp)?.name || (tp === 'income' ? 'Allowance' : 'Food');
                  setForm({ ...form, type: tp, categoryName: first });
                }}
                className={`py-2 text-xs font-medium rounded-lg capitalize ${
                  form.type === tp
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {tp}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Amount ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Date</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Category</label>
              <select
                value={form.categoryName}
                onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              >
                {categories
                  .filter((c) => c.type === form.type)
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Payment Method</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Description</label>
            <input
              type="text"
              placeholder="e.g., Coffee with friends, College books"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTxModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm font-medium">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              {editing ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Budget Modal */}
      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title="Monthly Spending Budget" size="sm">
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Overall Limit ({currency})
            </label>
            <input
              type="number"
              min="1"
              required
              value={newBudget}
              onChange={(e) => setNewBudget(e.target.value)}
              className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
            />
            <p className="text-xs text-[var(--ink-muted)] mt-1.5">
              Alerts appear automatically when spending reaches 80% and 100%.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBudgetModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm font-medium">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save Budget
            </button>
          </div>
        </form>
      </Modal>

      {/* Categories Modal */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title="Custom Categories" size="sm">
        <form onSubmit={handleAddCategory} className="flex flex-col gap-3 pb-4 border-b border-[var(--border-hairline)]">
          <div className="flex gap-2">
            <input
              type="text"
              required
              placeholder="New category name"
              value={newCat.name}
              onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
              className="input-field flex-1 px-3 py-2 text-sm"
            />
            <select
              value={newCat.type}
              onChange={(e) => setNewCat({ ...newCat, type: e.target.value as 'expense' | 'income' })}
              className="input-field px-2.5 py-2 text-sm"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>
          <button type="submit" className="btn-primary py-2 rounded-lg text-sm font-medium">
            Add Category
          </button>
        </form>
        <div className="mt-4 max-h-56 overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {categories.map((c) => (
            <div key={c.id} className="py-2 flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: c.color }} />
                {c.name}
                <span className="text-xs text-[var(--ink-muted)] capitalize">· {c.type}</span>
              </span>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Transaction"
        message="Remove this transaction from your expense ledger?"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
