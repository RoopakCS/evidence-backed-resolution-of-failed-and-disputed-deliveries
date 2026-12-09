import { CITIES, COUNTRIES, STATES } from '../../../pwa/form-options'

export function GeoDatalists() {
  return <>
    <datalist id="docket-country-options">{COUNTRIES.map(value => <option key={value} value={value} />)}</datalist>
    <datalist id="docket-state-options">{STATES.map(value => <option key={value} value={value} />)}</datalist>
    <datalist id="docket-city-options">{CITIES.map(value => <option key={value} value={value} />)}</datalist>
  </>
}
