import { useState, useEffect } from 'react';
import { api, toast, useQueryClient, Button } from '@vendure/dashboard';
import { UserIcon, XIcon, SearchIcon, UserPlusIcon, CheckIcon } from 'lucide-react';
import {
  setOrderCustomerDocument,
  setCustomerForDraftOrderDocument,
  createCustomerDocument,
  customersListDocument,
} from '../customer.graphql';

interface Customer {
  id: string;
  emailAddress: string;
  firstName: string;
  lastName: string;
}

const PLACEHOLDER_EMAIL_DOMAIN = 'subhakamana.store';

// Vendure requires a unique, non-null emailAddress on every Customer (it becomes the
// User identifier), so walk-in customers registered without one get a generated
// address that can never collide with a real or previously generated address.
const generatePlaceholderEmail = () =>
  `customer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@${PLACEHOLDER_EMAIL_DOMAIN}`;

export function CustomerOrderSelector({ context }: { context: { entity: any } }) {
  const order = context.entity;
  const orderId = order?.id;
  const currentCustomer: Customer | null = order?.customer ?? null;
  const isDraft = order?.state === 'Draft';

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'existing' | 'register'>('existing');

  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const queryClient = useQueryClient();

  const resetState = () => {
    setIsOpen(false);
    setSearchTerm('');
    setResults([]);
    setSelectedId(null);
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setActiveTab('existing');
  };

  useEffect(() => {
    if (searchTerm.length < 1) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data: any = await api.query(customersListDocument, {
          options: {
            filter: {
              _or: [
                { emailAddress: { contains: searchTerm } },
                { firstName: { contains: searchTerm } },
                { lastName: { contains: searchTerm } },
              ],
            },
            take: 10,
          },
        });
        setResults(data?.customers?.items ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const setCustomer = async (customerId: string) => {
    if (isDraft) {
      await api.mutate(setCustomerForDraftOrderDocument, {
        orderId: orderId!,
        customerId,
      });
    } else {
      await api.mutate(setOrderCustomerDocument, {
        input: { orderId: orderId!, customerId },
      });
    }
  };

  const handleSetExisting = async () => {
    if (!selectedId || !orderId) return;
    setSubmitting(true);
    try {
      await setCustomer(selectedId);
      toast.success('Customer set');
      queryClient.invalidateQueries();
      resetState();
    } catch (e: any) {
      toast.error(e?.response?.errors?.[0]?.message || 'Failed to set customer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async () => {
    if (!orderId || !firstName || !lastName) {
      toast.error('First name and last name are required');
      return;
    }
    setSubmitting(true);
    try {
      const result: any = await api.mutate(createCustomerDocument, {
        input: {
          firstName,
          lastName,
          emailAddress: email.trim() || generatePlaceholderEmail(),
          phoneNumber: phone || undefined,
        },
      });

      const created = result?.createCustomer;
      if (created?.__typename === 'EmailAddressConflictError') {
        toast.error(created.message);
        return;
      }

      const customerId = created?.id;
      if (!customerId) throw new Error('Failed to create customer');

      await setCustomer(customerId);

      toast.success('Customer registered and set');
      queryClient.invalidateQueries();
      resetState();
    } catch (e: any) {
      toast.error(e?.response?.errors?.[0]?.message || 'Failed to register customer');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {currentCustomer ? (
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" className="min-w-0 flex-1">
            <UserIcon className="mr-2 h-4 w-4 shrink-0" />
            <span className="truncate">
              {currentCustomer.firstName} {currentCustomer.lastName}
            </span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setIsOpen(true)}>
            Change
          </Button>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="w-full" onClick={() => setIsOpen(true)}>
          <UserIcon className="mr-2 h-4 w-4" />
          Set Customer
        </Button>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border shadow-2xl bg-background">
            <div className="flex items-center justify-between border-b px-6 py-4">
              <h2 className="text-lg font-semibold">Set Customer</h2>
              <button
                type="button"
                onClick={resetState}
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="flex border-b">
              <button
                type="button"
                onClick={() => setActiveTab('existing')}
                className={`flex flex-1 items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition ${
                  activeTab === 'existing'
                    ? 'border-b-2 border-foreground text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <SearchIcon className="h-4 w-4" />
                Existing Customer
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('register')}
                className={`flex flex-1 items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition ${
                  activeTab === 'register'
                    ? 'border-b-2 border-foreground text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <UserPlusIcon className="h-4 w-4" />
                Create New Customer
              </button>
            </div>

            <div className="p-6">
              {activeTab === 'existing' && (
                <div className="space-y-4">
                  <input
                    value={searchTerm}
                    onChange={e => {
                      setSearchTerm(e.target.value);
                      setSelectedId(null);
                    }}
                    placeholder="Search customers by name or email..."
                    className="w-full rounded-lg border bg-background px-4 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
                  />

                  <div className="max-h-60 space-y-1 overflow-y-auto">
                    {searching && (
                      <p className="py-4 text-center text-sm text-muted-foreground">Searching...</p>
                    )}
                    {!searching && searchTerm && results.length === 0 && (
                      <p className="py-4 text-center text-sm text-muted-foreground">No customers found</p>
                    )}
                    {results.map(c => (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition ${
                          selectedId === c.id ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">
                            {c.firstName} {c.lastName}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{c.emailAddress}</p>
                        </div>
                        {selectedId === c.id && <CheckIcon className="h-4 w-4 shrink-0 text-primary" />}
                      </button>
                    ))}
                  </div>

                  <Button className="w-full" disabled={!selectedId || submitting} onClick={handleSetExisting}>
                    {submitting ? 'Setting...' : 'Set Customer'}
                  </Button>
                </div>
              )}

              {activeTab === 'register' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">First Name *</label>
                      <input
                        value={firstName}
                        onChange={e => setFirstName(e.target.value)}
                        placeholder="John"
                        className="w-full rounded-lg border bg-background px-4 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Last Name *</label>
                      <input
                        value={lastName}
                        onChange={e => setLastName(e.target.value)}
                        placeholder="Doe"
                        className="w-full rounded-lg border bg-background px-4 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Email Address</label>
                    <input
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="john@example.com (optional)"
                      type="email"
                      className="w-full rounded-lg border bg-background px-4 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Phone Number</label>
                    <input
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="w-full rounded-lg border bg-background px-4 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
                    />
                  </div>

                  <Button
                    className="w-full"
                    disabled={!firstName || !lastName || submitting}
                    onClick={handleRegister}
                  >
                    {submitting ? 'Registering...' : 'Register & Set Customer'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
