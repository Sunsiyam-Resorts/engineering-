export function CardNumberInput({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div>
      <label className="label" htmlFor="cardNumber">
        Scan card number
      </label>
      <input
        id="cardNumber"
        name="cardNumber"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        className="input"
        placeholder="Click here, then scan your card"
        pattern="[0-9]{4,32}"
        minLength={4}
        maxLength={32}
        required
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby="readerHelp"
      />
      <p
        id="readerHelp"
        className="mt-2 text-xs leading-relaxed text-slate-500"
      >
        Scan into this field, then press Enter or use the button below.
      </p>
    </div>
  );
}
