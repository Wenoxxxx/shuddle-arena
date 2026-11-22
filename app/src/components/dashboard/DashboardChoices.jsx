/**
 * Segmented control for picking one of a few dashboard options.
 * @param {{label: string, choices: {key: string | number, label: string}[], value: string | number, onChange: (key: string | number) => void}} props - Accessible name, options, current value and setter.
 * @returns {import('react').ReactElement} The segmented control.
 */
export default function DashboardChoices({ label, choices, value, onChange }) {
  return (
    <div className="dashboard-choices" role="group" aria-label={label}>
      {choices.map(choice => (
        <button
          key={choice.key}
          type="button"
          className="dashboard-choice"
          aria-pressed={choice.key === value}
          onClick={() => onChange(choice.key)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
