import { type ReactNode, useState } from 'react';
import * as api from '../api.ts';
import { Field, ForCustomers, Form, focusOn, Links, leave, Missing, Page } from '../parts.tsx';
import { type Loaded, remember, useLoad, useShop } from '../shop.tsx';

export function Account() {
  return (
    <Page title="Your account">
      <ForCustomers>
        {({ firstName, lastName, username, email }) => (
          <>
            <AccountLinks />
            <dl className="card">
              <dt>Name</dt>
              <dd>
                {firstName} {lastName}
              </dd>
              <dt>User name</dt>
              <dd>{username}</dd>
              <dt>E-mail address</dt>
              <dd>{email || 'none'}</dd>
            </dl>
            <Saved />
          </>
        )}
      </ForCustomers>
    </Page>
  );
}

function Saved() {
  const address = useLoad(api.getAddress);
  const card = useLoad(api.getCard);
  return (
    <div className="columns">
      <AddressPart address={address} />
      <CardPart card={card} />
    </div>
  );
}

export function AccountLinks() {
  return (
    <div className="account">
      <Links name="Account" links={{ 'Your account': '/personal.html', 'Your orders': '/orders.html' }} />
      <SignOut />
    </div>
  );
}

function SignOut() {
  return (
    <Form
      quiet
      button="Sign out"
      send={async () => {
        await api.signOut();
        remember(false);
        await leave('/');
      }}
    >
      <p className="soft">This also empties your cart.</p>
    </Form>
  );
}

interface PartProps<T> {
  name: 'address' | 'card';
  part: Loaded<T | null>;
  text: (saved: T) => ReactNode;
  /** What stands in the form, and on its button. */
  fields: (before: T | null) => ReactNode;
  button: string;
  save: (fields: Record<string, string>) => Promise<T | null>;
  remove: (id: string) => Promise<unknown>;
}

/** What is saved, or a form for it. */
function Part<T extends { id: string }>({ name, part, text, fields, button, save, remove }: PartProps<T>) {
  const { say } = useShop();
  // What was saved, while somebody changes it. In that time this page has none, so nobody orders here with the old one.
  const [before, setBefore] = useState<T | null>(null);
  const saved = part.data;

  /** Every step takes away the button that was pressed. Without data the API says what it has now. */
  async function show(data?: T | null, before: T | null = null) {
    await focusOn(name);
    if (data === undefined) part.again();
    else part.set(data);
    setBefore(before);
  }

  return (
    <section className="card">
      <h2 id={name}>{name === 'card' ? 'Card' : 'Address'}</h2>
      {saved === undefined && <Missing parts={[part]} heading={name} />}
      {saved && (
        <>
          {text(saved)}
          <p className="buttons">
            <button type="button" onClick={() => show(null, saved)}>
              Change the {name}
            </button>
            <button
              type="button"
              onClick={async () => {
                say(undefined);
                const removed = remove(saved.id).then(
                  () => true,
                  (error) => say({ text: api.explain(error) }),
                );
                await focusOn(name);
                part.set();
                if (await removed) part.set(null);
                else part.again();
              }}
            >
              Remove the {name}
            </button>
          </p>
        </>
      )}
      {saved === null && (
        <Form
          button={button}
          aria-labelledby={name}
          send={async (values) => show(await save(values))}
          more={
            before && (
              <button type="button" onClick={() => api.changed().then(() => show())}>
                Cancel
              </button>
            )
          }
        >
          {fields(before)}
        </Form>
      )}
    </section>
  );
}

export const AddressPart = ({ address }: { address: Loaded<api.Address | null> }) => (
  <Part
    name="address"
    part={address}
    text={(saved) => <AddressText address={saved} />}
    button="Save the address"
    save={(fields) => api.saveAddress(fields as unknown as api.NewAddress)}
    remove={api.removeAddress}
    fields={(before) => (
      <>
        <div className="pair">
          <Field label="House number" name="number" defaultValue={before?.number} />
          <Field label="Street" name="street" autoComplete="address-line1" defaultValue={before?.street} />
        </div>
        <div className="pair">
          <Field label="Postal code" name="postcode" autoComplete="postal-code" defaultValue={before?.postcode} />
          <Field label="City" name="city" autoComplete="address-level2" defaultValue={before?.city} />
        </div>
        <Field label="Country" name="country" autoComplete="country-name" defaultValue={before?.country} />
      </>
    )}
  />
);

export function AddressText({ address }: { address: api.Address }) {
  return (
    <address>
      {address.number} {address.street}
      <br />
      {address.postcode} {address.city}
      <br />
      {address.country}
    </address>
  );
}

/** Numbers for tests. The API refuses the second one, so that this can be seen as well. */
const testCards = { '4242424242424242': 'accepted', '4000000000000002': 'refused' };

export const CardPart = ({ card }: { card: Loaded<api.Card | null> }) => (
  <Part
    name="card"
    part={card}
    text={(saved) => <p>Card ending in {saved.lastDigits}</p>}
    button="Use this card"
    save={({ card = '' }) => api.saveCard(card)}
    remove={api.removeCard}
    fields={() => (
      <>
        <p className="soft">Nobody pays here, so please do not look for your real card.</p>
        {Object.entries(testCards).map(([number, what]) => (
          <label key={number} className="check">
            <input type="radio" name="card" value={number} required />
            {`Test card ending in ${number.slice(-4)}, ${what}`}
          </label>
        ))}
      </>
    )}
  />
);
