import { useNavigate } from "react-router-dom";
import "./MembershipRequiredModal.css";

function MembershipRequiredModal({ open, onClose }) {
  const navigate = useNavigate();

  if (!open) return null;

  const openMembershipPage = () => {
    onClose?.();
    navigate("/membership");
  };

  return (
    <div
      className="membership-required-overlay"
      onClick={onClose}
      role="presentation"
    >
      <section
        className="membership-required-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="membership-required-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="membership-required-close"
          onClick={onClose}
          aria-label="Close membership message"
        >
          ×
        </button>

        <div className="membership-required-icon">
          <span>♥</span>
        </div>

        <h2 id="membership-required-title">
          Membership Required
        </h2>

        <p>
          An active UMUHUZA membership is required to use this feature.
          Choose a membership plan to continue.
        </p>

        <button
          type="button"
          className="membership-required-action"
          onClick={openMembershipPage}
        >
          View Membership Plans
        </button>

        <button
          type="button"
          className="membership-required-cancel"
          onClick={onClose}
        >
          Maybe Later
        </button>
      </section>
    </div>
  );
}

export default MembershipRequiredModal;
