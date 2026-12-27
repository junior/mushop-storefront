import { useState } from 'react';
import * as api from '../api.ts';
import { Field, Form, goTo, Missing, Page } from '../parts.tsx';
import { useLoad } from '../shop.tsx';

interface Review {
  name?: string;
  product?: string;
  paws?: string;
  words?: string;
}

export function Reviews() {
  const products = useLoad(api.getProducts);
  const [review, setReview] = useState<Review>();
  return (
    <Page title="Write a review">
      {review && (
        <section className="card">
          <h2 id="review" tabIndex={-1}>
            {review.product}
          </h2>
          <p>{`${review.paws} of 5 paws, from ${review.name}`}</p>
          <blockquote>{review.words}</blockquote>
          <p className="soft">Only you can see it. The shop has no service for reviews yet.</p>
        </section>
      )}
      {products.data ? (
        <Form
          className="card"
          aria-label="Review"
          button="Show the review"
          send={async (fields) => {
            setReview(fields);
            setTimeout(() => {
              const heading = document.getElementById('review');
              if (heading) goTo(heading);
            });
          }}
        >
          <Field label="Your name" name="name" autoComplete="given-name" />
          <label className="field">
            Product
            <select name="product" required defaultValue="">
              <option value="" disabled>
                Choose one
              </option>
              {products.data.map(({ id, title }) => (
                <option key={id}>{title}</option>
              ))}
            </select>
          </label>
          <fieldset className="paws">
            <legend>Paws</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="check">
                <input type="radio" name="paws" value={n} required />
                {n}
              </label>
            ))}
          </fieldset>
          <label className="field">
            What does your cat say?
            <textarea name="words" rows={4} required />
          </label>
        </Form>
      ) : (
        <Missing parts={[products]} />
      )}
    </Page>
  );
}
