import {
  Button, Checkbox, DrawerBody, DrawerFooter, DrawerHeader, DrawerHeaderTitle, Field, Input, OverlayDrawer, Radio, RadioGroup, Spinner, Tab, TabList,
} from '@fluentui/react-components';
import { DismissRegular } from '@fluentui/react-icons';
import { useState, type FormEvent } from 'react';
import { api, type Connection } from './api';
import { ErrorBar } from './ui';

const EXAMPLE = 'Endpoint=sb://my-namespace.servicebus.windows.net/;SharedAccessKeyName=my-policy;SharedAccessKey=AbC123exampleKey=';
const START = { connectionString: '', namespace: '', policy: '', key: '', entity: '', name: '', transport: 'websocket' };

export function ConnectDrawer({ open, canRemember, onClose, onConnected }: { open: boolean; canRemember: boolean; onClose: () => void; onConnected: (c: Connection) => void }) {
  const [mode, setMode] = useState<'string' | 'fields'>('string');
  const [form, setForm] = useState(START);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (name: keyof typeof START) => (_: unknown, d: { value: string }) => setForm((f) => ({ ...f, [name]: d.value }));

  function close() {
    if (busy) return;
    // Do not leave the key in the page after the panel is closed
    setForm(START);
    setError('');
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { connectionString, namespace, policy, key, ...rest } = form;
      const connection = await api.connect({ ...rest, ...(mode === 'string' ? { connectionString } : { namespace, policy, key }), remember });
      setForm(START);
      onConnected(connection);
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ready = mode === 'string' ? form.connectionString.trim() : form.namespace.trim() && form.policy.trim() && form.key.trim();
  return (
    <OverlayDrawer open={open} position="end" size="medium" onOpenChange={(_, d) => { if (!d.open) close(); }}>
      <form className="drawer-form" onSubmit={submit} autoComplete="off">
        <DrawerHeader>
          <DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Close" icon={<DismissRegular />} onClick={close} />}>Connect to a namespace</DrawerHeaderTitle>
        </DrawerHeader>
        <DrawerBody className="drawer-body">
          <p className="muted">In the Azure portal, open your Service Bus namespace and go to <b>Shared access policies</b>. The policy needs <b>Listen</b> to show messages, and <b>Manage</b> to list all queues and topics.</p>
          <TabList selectedValue={mode} onTabSelect={(_, d) => { setMode(d.value as typeof mode); setError(''); }}>
            <Tab value="string">Connection string</Tab>
            <Tab value="fields">Name and key</Tab>
          </TabList>
          {mode === 'string' ? (
            <Field label="Connection string" required hint={<span className="example">Example: {EXAMPLE}</span>}>
              <Input type="password" value={form.connectionString} onChange={set('connectionString')} placeholder={EXAMPLE} autoComplete="off" />
            </Field>
          ) : (
            <>
              <Field label="Namespace" required><Input value={form.namespace} onChange={set('namespace')} placeholder="my-namespace.servicebus.windows.net" /></Field>
              <Field label="Policy name" required><Input value={form.policy} onChange={set('policy')} placeholder="my-policy" /></Field>
              <Field label="Key" required><Input type="password" value={form.key} onChange={set('key')} placeholder="AbC123exampleKey=" autoComplete="off" /></Field>
            </>
          )}
          <Field label="Queue or subscription" hint="Only needed when the policy cannot list the namespace. ">
            <Input value={form.entity} onChange={set('entity')} placeholder="my-queue  or  my-topic/subscriptions/my-subscription" />
          </Field>
          <Field label="Display name" hint="Optional"><Input value={form.name} onChange={set('name')} placeholder="My test namespace" maxLength={80} /></Field>
          <Field label="Network">
            <RadioGroup value={form.transport} onChange={set('transport')}>
              <Radio value="websocket" label="Port 443 (works through most firewalls)" />
              <Radio value="amqp" label="Port 5671 (AMQP)" />
            </RadioGroup>
          </Field>
          <Checkbox checked={remember} disabled={!canRemember} onChange={(_, d) => setRemember(d.checked === true)}
            label={canRemember ? 'Remember on this computer (the key is protected by your user account)' : 'Remembering is not available on this system'} />
          {error && <ErrorBar message={error} />}
        </DrawerBody>
        <DrawerFooter>
          <Button type="submit" appearance="primary" disabled={!ready || busy} icon={busy ? <Spinner size="tiny" /> : undefined}>{busy ? 'Connecting…' : 'Connect'}</Button>
          <Button onClick={close} disabled={busy}>Cancel</Button>
        </DrawerFooter>
      </form>
    </OverlayDrawer>
  );
}