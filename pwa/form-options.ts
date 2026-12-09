// Suggestions never restrict a valid address. Drivers and customers may type any location.
export const PHONE_CODES = [
  { code: '+91', label: 'India +91' }, { code: '+1', label: 'US / Canada +1' },
  { code: '+44', label: 'UK +44' }, { code: '+971', label: 'UAE +971' },
  { code: '+65', label: 'Singapore +65' }, { code: '+61', label: 'Australia +61' },
  { code: '+49', label: 'Germany +49' }, { code: '+33', label: 'France +33' },
  { code: '+81', label: 'Japan +81' }, { code: '+82', label: 'South Korea +82' },
  { code: '+966', label: 'Saudi Arabia +966' }, { code: '+974', label: 'Qatar +974' },
  { code: '+880', label: 'Bangladesh +880' }, { code: '+94', label: 'Sri Lanka +94' },
  { code: '+977', label: 'Nepal +977' }, { code: '+60', label: 'Malaysia +60' },
] as const

export function phoneWithCode(code: string, local: string): string {
  const value = local.trim().replace(/[\s().-]/g, '')
  if (value.startsWith('+')) return value
  return `${code || '+91'}${value}`
}

export function splitPhone(value: string): { code: string; national: string } {
  const text = value.trim()
  const match = [...PHONE_CODES].sort((a,b) => b.code.length-a.code.length).find(item => text.startsWith(item.code))
  return match ? {code: match.code, national: text.slice(match.code.length).trim()} : {code: text.startsWith('+') ? '' : '+91', national: text}
}

export const COUNTRIES = ['India','United States','Canada','United Kingdom','United Arab Emirates','Singapore','Australia','Germany','France','Japan','South Korea','Saudi Arabia','Qatar','Bangladesh','Sri Lanka','Nepal','Malaysia','New Zealand','Netherlands','Switzerland','South Africa','Pakistan','Indonesia','Thailand','Brazil','Mexico']
export const STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','California','Florida','Illinois','New York','Texas','Ontario','Quebec','England','Scotland','Wales','Dubai','Abu Dhabi','Singapore']
export const CITIES = ['Ahmedabad','Bengaluru','Chennai','Coimbatore','Delhi','Hyderabad','Jaipur','Kochi','Kolkata','Madurai','Mumbai','Pune','Tiruchirappalli','Thiruvananthapuram','Toronto','Vancouver','London','New York','Los Angeles','San Francisco','Dubai','Abu Dhabi','Singapore','Sydney','Melbourne']
