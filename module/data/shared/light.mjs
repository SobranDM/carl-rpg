/**
 * The light a gear item gives while held, or a toggled Spell while it's on
 * (Vision & Light, p.69: a torch gives 20 feet of bright light and another
 * 20 feet of dim light past that). In feet: `bright` is the bright radius,
 * `dim` the dim ring past it - the book's way of putting it - so a torch is
 * 20/20. 0/0 is no light. module/helpers/held-light.mjs puts it on the
 * holder's tokens.
 * @returns {foundry.data.fields.SchemaField}
 */
export function defineLightField() {
  const fields = foundry.data.fields;
  const feet = () =>
    new fields.NumberField({ required: true, nullable: false, initial: 0, min: 0 });
  return new fields.SchemaField({ bright: feet(), dim: feet() });
}
