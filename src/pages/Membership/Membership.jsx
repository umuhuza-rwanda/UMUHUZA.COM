import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import "./Membership.css";

const PAYMENT_METHODS = [
  { value: "mtn_mobile_money", label: "MTN Mobile Money", currency: "RWF" },
  { value: "airtel_money", label: "Airtel Money", currency: "RWF" },
  { value: "usdt_bep20", label: "USDT — BEP20", currency: "USDT" },
  { value: "usdt_trc20", label: "USDT — TRC20", currency: "USDT" },
];

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString();
};

const formatRwf = (value) =>
  `${Number(value || 0).toLocaleString()} RWF`;

function Membership() {
  const [userId, setUserId] = useState(null);
  const [plans, setPlans] = useState([]);
  const [instructions, setInstructions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [memberships, setMemberships] = useState([]);

  const [selectedPlan, setSelectedPlan] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("mtn_mobile_money");
  const [amountPaid, setAmountPaid] = useState("");
  const [transactionReference, setTransactionReference] = useState("");
  const [proofFile, setProofFile] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const selectedPaymentMethod = PAYMENT_METHODS.find(
    (method) => method.value === paymentMethod
  );

  const selectedPlanData = useMemo(
    () => plans.find((plan) => plan.plan_id === selectedPlan),
    [plans, selectedPlan]
  );

  const selectedInstructions = useMemo(
    () =>
      instructions.filter(
        (item) => item.payment_method === paymentMethod
      ),
    [instructions, paymentMethod]
  );

  const planName = useCallback(
    (planId) =>
      plans.find((plan) => plan.plan_id === planId)?.plan_name ||
      planId ||
      "Membership",
    [plans]
  );

  const loadMemberData = useCallback(async (id) => {
    const [
      plansResult,
      instructionsResult,
      paymentsResult,
      membershipsResult,
    ] = await Promise.all([
      supabase
        .from("membership_plans")
        .select("*")
        .eq("is_active", true)
        .order("price_rwf", { ascending: true }),

      supabase
        .from("membership_payment_instructions")
        .select("*")
        .eq("is_active", true)
        .order("display_order", { ascending: true }),

      supabase
        .from("membership_payment_requests")
        .select(
          "id,plan_id,amount_paid,payment_currency,payment_method,transaction_reference,status,admin_note,created_at,reviewed_at"
        )
        .eq("user_id", id)
        .order("created_at", { ascending: false }),

      supabase
        .from("memberships")
        .select(
          "id,plan_id,starts_at,expires_at,status,created_at"
        )
        .eq("user_id", id)
        .order("starts_at", { ascending: false }),
    ]);

    const firstError =
      plansResult.error ||
      instructionsResult.error ||
      paymentsResult.error ||
      membershipsResult.error;

    if (firstError) throw firstError;

    setPlans(plansResult.data || []);
    setInstructions(instructionsResult.data || []);
    setPayments(paymentsResult.data || []);
    setMemberships(membershipsResult.data || []);

    if (plansResult.data?.length) {
      setSelectedPlan((current) =>
        current || plansResult.data[0].plan_id
      );
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const initialize = async () => {
      try {
        setLoading(true);
        setErrorMessage("");

        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error) throw error;
        if (!user) throw new Error("Please sign in to view membership.");

        if (!mounted) return;

        setUserId(user.id);
        await loadMemberData(user.id);
      } catch (error) {
        console.error("Membership page loading failed:", error);
        if (mounted) {
          setErrorMessage(
            error.message || "Unable to load membership information."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initialize();

    return () => {
      mounted = false;
    };
  }, [loadMemberData]);

  const handlePaymentMethodChange = (event) => {
    const method = PAYMENT_METHODS.find(
      (item) => item.value === event.target.value
    );

    setPaymentMethod(event.target.value);
    setAmountPaid("");
    setProofFile(null);

    if (method?.currency === "RWF") {
      setAmountPaid("");
    }
  };

  const handleSubmitPayment = async (event) => {
    event.preventDefault();

    setErrorMessage("");
    setSuccessMessage("");

    if (!userId) {
      setErrorMessage("Please sign in before submitting payment.");
      return;
    }

    if (!selectedPlanData) {
      setErrorMessage("Please select a membership plan.");
      return;
    }

    const paidAmount = Number(amountPaid);

    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
      setErrorMessage("Enter a valid amount paid.");
      return;
    }

    if (!transactionReference.trim() && !proofFile) {
      setErrorMessage(
        "Enter a transaction reference or upload payment proof."
      );
      return;
    }

    if (proofFile) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "application/pdf",
      ];

      if (!allowedTypes.includes(proofFile.type)) {
        setErrorMessage("Proof must be a JPG, PNG, or PDF file.");
        return;
      }

      if (proofFile.size > 5 * 1024 * 1024) {
        setErrorMessage("Payment proof must not exceed 5 MB.");
        return;
      }
    }

    if (
      !selectedPaymentMethod ||
      selectedPaymentMethod.currency !==
        PAYMENT_METHODS.find((item) => item.value === paymentMethod)?.currency
    ) {
      setErrorMessage("Please select a valid payment method.");
      return;
    }

    setSubmitting(true);

    try {
      let proofPath = null;

      if (proofFile) {
        const { data, error } = await supabase.functions.invoke(
          "r2-upload-url",
          {
            body: {
              category: "membership_proof",
              contentType: proofFile.type,
              fileSize: proofFile.size,
            },
          }
        );

        if (
          error ||
          !data?.success ||
          !data?.uploadUrl ||
          !data?.objectKey
        ) {
          throw error || new Error(
            data?.error || "Unable to prepare payment-proof upload."
          );
        }

        const uploadResponse = await fetch(data.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": proofFile.type,
          },
          body: proofFile,
        });

        if (!uploadResponse.ok) {
          throw new Error("Payment-proof upload failed. Please try again.");
        }

        proofPath = data.objectKey;
      }

      const { error: insertError } = await supabase
        .from("membership_payment_requests")
        .insert({
          user_id: userId,
          plan_id: selectedPlan,
          amount_paid: paidAmount,
          payment_currency: selectedPaymentMethod.currency,
          payment_method: paymentMethod,
          transaction_reference:
            transactionReference.trim() || null,
          proof_path: proofPath,
        });

      if (insertError) throw insertError;

      setSuccessMessage(
        "Your payment request has been submitted. It is awaiting admin review."
      );

      setAmountPaid("");
      setTransactionReference("");
      setProofFile(null);

      const fileInput = document.getElementById(
        "membership-proof-file"
      );
      if (fileInput) fileInput.value = "";

      await loadMemberData(userId);
    } catch (error) {
      console.error("Membership payment submission failed:", error);
      setErrorMessage(
        error.message || "Unable to submit your payment request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const getMembershipState = (membership) => {
    const now = Date.now();
    const start = new Date(membership.starts_at).getTime();
    const expiry = new Date(membership.expires_at).getTime();

    if (start > now) return "Scheduled";
    if (start <= now && now < expiry) return "Active";
    return "Expired";
  };

  if (loading) {
    return (
      <main className="membership-page">
        <div className="membership-loading">
          Loading membership information...
        </div>
      </main>
    );
  }

  return (
    <main className="membership-page">
      <div className="membership-container">
        <header className="membership-header">
          <span className="membership-eyebrow">UMUHUZA MEMBERSHIP</span>
          <h1>Choose Your Membership</h1>
          <p>
            Select a plan, complete your payment, and submit your
            transaction details for verification.
          </p>
        </header>

        {errorMessage && (
          <div className="membership-alert membership-alert-error">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div className="membership-alert membership-alert-success">
            {successMessage}
          </div>
        )}

        <section className="membership-section">
          <div className="membership-section-heading">
            <h2>Available Plans</h2>
            <p>Each membership plan lasts 30 days.</p>
          </div>

          <div className="membership-plans-grid">
            {plans.map((plan) => (
              <article
                key={plan.plan_id}
                className={`membership-plan-card ${
                  selectedPlan === plan.plan_id
                    ? "membership-plan-selected"
                    : ""
                }`}
              >
                <div className="membership-plan-top">
                  <h3>{plan.plan_name}</h3>
                  <span className="membership-plan-duration">
                    {plan.duration_days} days
                  </span>
                </div>

                <div className="membership-plan-price">
                  {formatRwf(plan.price_rwf)}
                </div>

                <ul className="membership-features">
                  {(plan.features || []).map((feature, index) => (
                    <li key={`${plan.plan_id}-${index}`}>
                      <span aria-hidden="true">✓</span>
                      {feature}
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={
                    selectedPlan === plan.plan_id
                      ? "membership-select-button selected"
                      : "membership-select-button"
                  }
                  onClick={() => setSelectedPlan(plan.plan_id)}
                >
                  {selectedPlan === plan.plan_id
                    ? "Selected"
                    : "Choose Plan"}
                </button>
              </article>
            ))}
          </div>

          {plans.length === 0 && (
            <p className="membership-empty">
              No membership plans are currently available.
            </p>
          )}
        </section>

        <section className="membership-section membership-payment-section">
          <div className="membership-section-heading">
            <h2>Submit Your Payment</h2>
            <p>
              Selected plan:{" "}
              <strong>
                {selectedPlanData?.plan_name || "Not selected"}
              </strong>
              {selectedPlanData && (
                <> — {formatRwf(selectedPlanData.price_rwf)}</>
              )}
            </p>
          </div>

          <form
            className="membership-payment-form"
            onSubmit={handleSubmitPayment}
          >
            <div className="membership-form-group">
              <label htmlFor="membership-payment-method">
                Payment method
              </label>
              <select
                id="membership-payment-method"
                value={paymentMethod}
                onChange={handlePaymentMethodChange}
                required
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method.value} value={method.value}>
                    {method.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="membership-instructions">
              <h3>Payment Instructions</h3>

              {selectedInstructions.length > 0 ? (
                selectedInstructions.map((item) => (
                  <div
                    className="membership-instruction-card"
                    key={item.instruction_id}
                  >
                    <div>
                      <span className="membership-instruction-label">
                        {item.display_name}
                      </span>
                      <strong>{item.destination}</strong>
                    </div>

                    {item.account_name && (
                      <p>
                        Account name: <strong>{item.account_name}</strong>
                      </p>
                    )}

                    {item.network && (
                      <p>
                        Network: <strong>{item.network}</strong>
                      </p>
                    )}

                    <p>
                      Currency: <strong>{item.currency}</strong>
                    </p>
                  </div>
                ))
              ) : (
                <p className="membership-empty">
                  No active instructions are available for this payment
                  method. Please contact UMUHUZA support.
                </p>
              )}

              {paymentMethod === "usdt_bep20" && (
                <p className="membership-network-warning">
                  Send USDT only through the BEP20 network.
                </p>
              )}

              {paymentMethod === "usdt_trc20" && (
                <p className="membership-network-warning">
                  Send USDT only through the TRC20 network.
                </p>
              )}
            </div>

            <div className="membership-form-group">
              <label htmlFor="membership-amount">
                Amount paid ({selectedPaymentMethod?.currency || "RWF"})
              </label>
              <input
                id="membership-amount"
                type="number"
                min="0.01"
                step="any"
                value={amountPaid}
                onChange={(event) => setAmountPaid(event.target.value)}
                placeholder="Enter the amount you paid"
                required
              />
              <small>
                Enter the actual amount sent. The server calculates the
                membership plan price independently.
              </small>
            </div>

            <div className="membership-form-group">
              <label htmlFor="membership-reference">
                Transaction reference
                <span className="membership-optional"> (optional if proof is uploaded)</span>
              </label>
              <input
                id="membership-reference"
                type="text"
                value={transactionReference}
                onChange={(event) =>
                  setTransactionReference(event.target.value)
                }
                placeholder="Enter your transaction ID or reference"
                maxLength={200}
              />
            </div>

            <div className="membership-form-group">
              <label htmlFor="membership-proof-file">
                Payment screenshot or document
                <span className="membership-optional"> (optional if reference is entered)</span>
              </label>
              <input
                id="membership-proof-file"
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                onChange={(event) =>
                  setProofFile(event.target.files?.[0] || null)
                }
              />
              <small>JPG, PNG, or PDF. Maximum file size: 5 MB.</small>
              {proofFile && (
                <span className="membership-file-name">
                  Selected: {proofFile.name}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="membership-submit-button"
              disabled={submitting || plans.length === 0}
            >
              {submitting
                ? "Submitting payment..."
                : "Submit Payment for Review"}
            </button>

            <p className="membership-review-note">
              Your membership is not activated automatically when you
              submit payment. An administrator must verify and approve
              your payment first.
            </p>
          </form>
        </section>

        <section className="membership-section">
          <div className="membership-section-heading">
            <h2>Your Membership History</h2>
            <p>Review your active, scheduled, and expired memberships.</p>
          </div>

          {memberships.length > 0 ? (
            <div className="membership-history-list">
              {memberships.map((membership) => {
                const state = getMembershipState(membership);

                return (
                  <article
                    className="membership-history-card"
                    key={membership.id}
                  >
                    <div>
                      <h3>{planName(membership.plan_id)}</h3>
                      <p>Starts: {formatDate(membership.starts_at)}</p>
                      <p>Expires: {formatDate(membership.expires_at)}</p>
                    </div>
                    <span
                      className={`membership-status membership-status-${state.toLowerCase()}`}
                    >
                      {state}
                    </span>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="membership-empty">
              You do not have any membership records yet.
            </p>
          )}
        </section>

        <section className="membership-section">
          <div className="membership-section-heading">
            <h2>Your Payment Requests</h2>
            <p>Track the review status of your submitted payments.</p>
          </div>

          {payments.length > 0 ? (
            <div className="membership-history-list">
              {payments.map((payment) => (
                <article
                  className="membership-history-card membership-payment-history-card"
                  key={payment.id}
                >
                  <div>
                    <h3>{planName(payment.plan_id)}</h3>
                    <p>
                      Paid:{" "}
                      {Number(payment.amount_paid || 0).toLocaleString()}{" "}
                      {payment.payment_currency}
                    </p>
                    <p>
                      Method:{" "}
                      {PAYMENT_METHODS.find(
                        (method) =>
                          method.value === payment.payment_method
                      )?.label || payment.payment_method}
                    </p>
                    <p>Submitted: {formatDate(payment.created_at)}</p>

                    {payment.transaction_reference && (
                      <p>
                        Reference: {payment.transaction_reference}
                      </p>
                    )}

                    {payment.admin_note && (
                      <p className="membership-admin-note">
                        Admin note: {payment.admin_note}
                      </p>
                    )}
                  </div>

                  <span
                    className={`membership-status membership-status-${(
                      payment.status || "pending"
                    ).toLowerCase()}`}
                  >
                    {payment.status || "Pending"}
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <p className="membership-empty">
              You have not submitted any payment requests yet.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

export default Membership;

