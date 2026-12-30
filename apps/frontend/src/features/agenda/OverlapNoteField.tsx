/**
 * A observação do encaixe, sempre opcional (D-257): o aviso diz o que está
 * acontecendo, e tocar em "mesmo assim" já é a decisão.
 */
export function OverlapNoteField({
  id,
  onChange,
  value,
}: {
  id: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <div className="agenda-new-block">
      <label className="label" htmlFor={id}>
        Observação (opcional)
      </label>
      <input
        className="input"
        id={id}
        maxLength={500}
        onChange={(event) => onChange(event.target.value)}
        type="text"
        value={value}
      />
    </div>
  );
}
