import React, { useState } from 'react';
import { authApi } from '../api';
import { ALLERGEN_OPTIONS, DIET_OPTIONS, SUPPORTED_CITIES } from '../constants';
import { BrandWordmark } from './BrandLogo';
import { LeafIcon, ShieldIcon, SparkIcon } from './Icons';

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState([]);
  const [city, setCity] = useState('Bengaluru');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [budget, setBudget] = useState('800');

  function toggleAllergen(item) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      let result;
      if (mode === 'login') {
        result = await authApi.login({
          email: email.trim(),
          password,
        });
      } else {
        const parsedBudget = budget.trim() ? Number(budget.trim()) : null;
        if (parsedBudget !== null && (!Number.isInteger(parsedBudget) || parsedBudget <= 0)) {
          throw new Error('Budget must be a positive whole number.');
        }
        result = await authApi.signup({
          email: email.trim(),
          name: name.trim(),
          password,
          diet,
          allergens,
          city: city.trim() || 'Bengaluru',
          delivery_address: deliveryAddress.trim() || null,
          budget: parsedBudget,
        });
      }
      onAuthenticated(result.token, result.user);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-visual" aria-label="Twiggy Genie culinary showcase">
        <img
          src="/images/auth-hero.jpg"
          alt="Artisanal Indian dishes on deep forest green linen"
          className="auth-visual-img"
        />
        <div className="auth-visual-overlay" />
        <div className="auth-visual-content">
          <BrandWordmark size={46} variant="light" subtitle="Culinary AI Assistant" />
          <div className="auth-visual-copy">
            <span className="eyebrow">Private, Local &amp; Verified</span>
            <h1>Thoughtful dining, tailored to every plate you trust.</h1>
            <p>
              Discover curated kitchens, enforce your dietary and allergen boundaries automatically,
              and approve every order before it leaves the kitchen.
            </p>
            <div className="auth-pillars">
              <div className="auth-pillar">
                <LeafIcon size={16} />
                <span>Diet &amp; Jain guardrails</span>
              </div>
              <div className="auth-pillar">
                <ShieldIcon size={16} />
                <span>Allergen &amp; approval locks</span>
              </div>
              <div className="auth-pillar">
                <SparkIcon size={16} />
                <span>Local Ollama + MCP</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-mobile-brand">
          <BrandWordmark size={40} variant="forest" subtitle="Culinary AI Assistant" />
        </div>

        <div className="auth-card">
          <div className="auth-card-head">
            <h2>{mode === 'login' ? 'Welcome back' : 'Create your table'}</h2>
            <p className="muted">
              {mode === 'login'
                ? 'Sign in to continue ordering with your personal Genie.'
                : 'Set your taste profile once — Twiggy Genie enforces it everywhere.'}
            </p>
          </div>

          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
              onClick={() => switchMode('signup')}
            >
              Sign up
            </button>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <label className="field">
                <span>Full name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Mehta"
                  required
                />
              </label>
            )}

            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </label>

            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={mode === 'signup' ? 6 : 1}
                required
              />
            </label>

            {mode === 'signup' && (
              <>
                <div className="field-row">
                  <label className="field">
                    <span>Diet profile</span>
                    <select value={diet} onChange={(e) => setDiet(e.target.value)}>
                      {DIET_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>City</span>
                    <input
                      type="text"
                      list="twiggy-cities"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Bengaluru"
                      required
                    />
                    <datalist id="twiggy-cities">
                      {SUPPORTED_CITIES.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </label>
                </div>

                <div className="field-row">
                  <label className="field">
                    <span>Default budget (₹)</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="800"
                    />
                  </label>

                  <label className="field">
                    <span>Delivery address</span>
                    <input
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="12 MG Road, Indiranagar"
                    />
                  </label>
                </div>

                <div className="field">
                  <span>Allergens to strictly block</span>
                  <div className="chip-grid">
                    {ALLERGEN_OPTIONS.map((item) => {
                      const selected = allergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          className={`chip-toggle ${selected ? 'selected' : ''}`}
                          onClick={() => toggleAllergen(item)}
                        >
                          {item.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button type="submit" className="btn btn-cta btn-block" disabled={loading}>
              {loading
                ? mode === 'login'
                  ? 'Signing you in...'
                  : 'Preparing your profile...'
                : mode === 'login'
                  ? 'Continue to Twiggy Genie'
                  : 'Create account'}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
