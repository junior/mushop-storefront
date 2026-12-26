import * as api from '../api.ts';
import { Field, Form, leave, Missing, Page, parameter } from '../parts.tsx';
import { noCookie, remember, useLoad, useShop } from '../shop.tsx';
import { pageAt } from '../titles.ts';
import { AccountLinks } from './account.tsx';

/** Goes on to the page that wanted somebody to sign in. Only to a page of this shop, whatever the address says. */
async function enter(customer: Promise<api.Customer | null | undefined>) {
  if ((await customer) === null) throw new api.Problem(noCookie);
  remember(true);
  const next = document.createElement('a');
  next.href = parameter('next') || '/';
  // Nobody wants to read "Something went wrong" after a sign-in that has worked.
  const good = pageAt(next.pathname) && !/error|50x|404/.test(next.pathname);
  await leave(good ? next.pathname + next.search + next.hash : '/', 'replace');
}

export function SignIn() {
  const { customer } = useShop();
  const settings = useLoad(api.getSettings);
  const guest = settings.data?.guest;

  if (customer.data)
    return (
      <Page title="You are signed in">
        <p>
          Hello {customer.data.firstName} {customer.data.lastName}.
        </p>
        <AccountLinks />
      </Page>
    );

  if (customer.data === undefined)
    return (
      <Page title="Sign in">
        <Missing parts={[customer]} />
      </Page>
    );

  return (
    <Page title="Sign in">
      <div className="columns">
        <section className="card">
          <Form
            button="Sign in"
            aria-label="Sign in"
            send={({ username = '', password = '' }) => enter(api.signIn(username, password))}
          >
            <Field label="User name" name="username" autoComplete="username" />
            <Field label="Password" name="password" type="password" autoComplete="current-password" />
          </Form>
          {guest && (
            <Form
              quiet
              button="Use the sample customer"
              send={() => enter(api.signIn(guest.username, guest.password))}
            />
          )}
        </section>
        <section className="card">
          <h2>New here?</h2>
          <Form
            button="Create the account"
            aria-label="Create an account"
            send={(fields) => enter(api.register(fields as unknown as Parameters<typeof api.register>[0]))}
          >
            <p className="soft">This is a demo. Please think of a password that you use nowhere else.</p>
            <div className="pair">
              <Field label="First name" name="firstName" autoComplete="given-name" />
              <Field label="Last name" name="lastName" autoComplete="family-name" />
            </div>
            <Field label="E-mail address (optional)" name="email" type="email" autoComplete="email" required={false} />
            <Field label="User name" name="username" autoComplete="username" />
            <Field label="Password" name="password" type="password" autoComplete="new-password" />
          </Form>
        </section>
      </div>
    </Page>
  );
}
