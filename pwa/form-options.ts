import { PHONE_CODES_DATA } from './geo-phone-codes'

// Suggestions never restrict a valid address. Drivers and customers may type any location.
export const PHONE_CODES = PHONE_CODES_DATA

export function phoneWithCode(code: string, local: string): string {
  const value = local.trim().replace(/[\s().-]/g, '')
  if (value.startsWith('+')) return value
  const prefix = (code || '+91').replace(/-/g, '')
  return `${prefix}${value}`
}

export function splitPhone(value: string): { code: string; national: string } {
  const text = value.trim()
  const match = [...PHONE_CODES].sort((a,b) => b.code.length-a.code.length).find(item => text.startsWith(item.code))
  return match ? {code: match.code, national: text.slice(match.code.length).trim()} : {code: text.startsWith('+') ? '' : '+91', national: text}
}

export const COUNTRIES = ['India','United States','Canada','United Kingdom','United Arab Emirates','Singapore','Australia','Germany','France','Japan','South Korea','Saudi Arabia','Qatar','Bangladesh','Sri Lanka','Nepal','Malaysia','New Zealand','Netherlands','Switzerland','South Africa','Pakistan','Indonesia','Thailand','Brazil','Mexico']
export const STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','California','Florida','Illinois','New York','Texas','Ontario','Quebec','England','Scotland','Wales','Dubai','Abu Dhabi','Singapore']
export const CITIES = ['Ahmedabad','Bengaluru','Chennai','Coimbatore','Delhi','Hyderabad','Jaipur','Kochi','Kolkata','Madurai','Mumbai','Pune','Tiruchirappalli','Thiruvananthapuram','Toronto','Vancouver','London','New York','Los Angeles','San Francisco','Dubai','Abu Dhabi','Singapore','Sydney','Melbourne']
