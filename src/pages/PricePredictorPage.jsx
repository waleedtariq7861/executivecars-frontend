import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, CheckCircle2, Info, Printer, RotateCcw, Sparkles, TrendingUp,
} from 'lucide-react'
import Navbar from '../components/Navbar.jsx'
import Footer from '../components/Footer.jsx'
import Button from '../components/ui/Button.jsx'
import { Alert, Skeleton } from '../components/ui/Feedback.jsx'
import { FormField, Input, Select } from '../components/ui/FormControls.jsx'
import { formatMarketPkr, formatPkr } from '../utils/format.js'
import { digitsOnly, numericInputProps } from '../utils/inputValidation.js'
import api from '../api/api.js'

const currentYear = new Date().getFullYear()
const initialForm = {
  make: '',
  model: '',
  variant: '',
  year: currentYear - 3,
  mileage: 30_000,
  engineCapacity: '',
  transmission: '',
  fuelType: '',
  city: 'Rawalpindi',
  registrationCity: 'Rawalpindi',
  condition: 'Good',
  assemblyType: '',
  bodyType: '',
}

const optionValues = items => (items || []).map(item => typeof item === 'string' ? item : item.value).filter(Boolean)
// The value of the last variant option. It is never sent as a variant: the request says variantNotListed instead.
const NOT_LISTED = '__not_listed__'
const only = values => (values?.length === 1 ? values[0] : '')
// Specifications a variant may come in more than one way; the customer must pick one of the variant's values.
const choiceMessages = {
  engineCapacity: 'Select the engine capacity for this variant.',
  transmission: 'Select the transmission for this variant.',
  fuelType: 'Select the fuel type for this variant.',
  assemblyType: 'Select the assembly type for this variant.',
}

// The model measures a car's age from the year its training data ends, not from today, so "Vehicle age: 1 years"
// would read wrongly to a customer. The factor is really driven by the model year, so say that instead.
const factorLabelFor = (factor, modelYear) => {
  const label = typeof factor === 'string' ? factor : `${factor.label}: ${factor.value}`
  return modelYear && /^Vehicle age:/i.test(label) ? `Model year: ${modelYear}` : label
}

const clientValidate = (form, { variantRequired = false, variantChoices = {} } = {}) => {
  const errors = {}
  if (!form.make) errors.make = 'Select a vehicle make.'
  if (!form.model) errors.model = 'Select a model for the chosen make.'
  if (!Number.isInteger(Number(form.year)) || Number(form.year) < 1980 || Number(form.year) > currentYear + 1) errors.year = 'Enter a valid model year.'
  if (variantRequired && !form.variant) errors.variant = 'Select your variant, or choose "My variant is not listed".'
  if (form.mileage === '' || !Number.isFinite(Number(form.mileage)) || Number(form.mileage) < 0 || Number(form.mileage) > 1_000_000) errors.mileage = 'Mileage must be between 0 and 1,000,000 km.'
  if (form.engineCapacity === '' || !Number.isFinite(Number(form.engineCapacity)) || Number(form.engineCapacity) < 300 || Number(form.engineCapacity) > 10_000) errors.engineCapacity = 'Engine capacity must be between 300 and 10,000 cc.'
  // A specification the chosen variant comes in several ways is asked for by name rather than by range.
  for (const [field, values] of Object.entries(variantChoices)) {
    if (values.length > 1 && !form[field]) errors[field] = choiceMessages[field]
  }
  return errors
}

const fieldIds = {
  make: 'predict-make', model: 'predict-model', year: 'predict-year', variant: 'predict-variant',
  mileage: 'predict-mileage', engineCapacity: 'predict-engine', transmission: 'predict-transmission',
  fuelType: 'predict-fuel', bodyType: 'predict-body', assemblyType: 'predict-assembly',
  city: 'predict-city', registrationCity: 'predict-registration', condition: 'predict-condition',
}

const focusFirstInvalidField = errors => {
  const id = fieldIds[Object.keys(errors || {})[0]]
  if (!id) return
  window.requestAnimationFrame(() => {
    const field = document.getElementById(id)
    // A specification the chosen variant locks cannot take focus; the variant is what the customer can change.
    const target = field?.disabled ? document.getElementById(fieldIds.variant) : field
    target?.focus()
  })
}

export default function PricePredictorPage() {
  const [form, setForm] = useState(initialForm)
  const [result, setResult] = useState(null)
  const [valuedYear, setValuedYear] = useState(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const resultRef = useRef(null)
  const [metadata, setMetadata] = useState(null)
  const [optionResponse, setOptionResponse] = useState(null)
  // 'loading' | 'ready' | 'unavailable': the form is built from what the server offers, so when that cannot be
  // loaded the page says so and offers a retry instead of guessing a list of its own.
  const [metadataStatus, setMetadataStatus] = useState('loading')
  const [optionsFailed, setOptionsFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setMetadataStatus('loading')
    api.get('/predict-price/options')
      .then(({ data }) => {
        if (!active) return
        if (data?.available) { setMetadata(data); setMetadataStatus('ready') } else setMetadataStatus('unavailable')
      })
      .catch(() => { if (active) setMetadataStatus('unavailable') })
    return () => { active = false }
  }, [loadAttempt])
  // On narrow screens the result sits below the form: bring it into view and announce it.
  useEffect(() => {
    if (!result || !resultRef.current) return
    resultRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    resultRef.current.focus({ preventScroll: true })
  }, [result])
  const optionKey = JSON.stringify([form.make, form.model, form.year])
  useEffect(() => {
    let active = true
    const params = {}
    if (form.make) params.make = form.make
    if (form.model) params.model = form.model
    if (form.year) params.year = form.year
    api.get('/vehicle-options', { params })
      .then(({ data }) => { if (active) { setOptionResponse({ key: optionKey, data }); setOptionsFailed(false) } })
      .catch(() => { if (active) setOptionsFailed(true) })
    return () => { active = false }
  }, [form.make, form.model, form.year, optionKey, loadAttempt])

  const vehicleOptions = optionResponse?.key === optionKey ? optionResponse.data : null
  const catalog = metadata?.inputCatalog
  const makes = vehicleOptions?.makes?.length ? vehicleOptions.makes : (catalog?.makes?.map(item => item.make) || [])
  const models = vehicleOptions?.models || []
  const years = vehicleOptions?.years || []
  const variants = vehicleOptions?.variants || []
  const variant = variants.find(item => item.name === form.variant)
  const identityReady = Boolean(form.make && form.model && form.year)
  const variantRequired = vehicleOptions?.coverageLevel === 'variants' && variants.length > 0
  const cities = optionValues(catalog?.listingCities)
  const registrationCities = optionValues(catalog?.registrationCities)
  const bodyTypes = optionValues(catalog?.bodyTypes)
  const transmissions = optionValues(catalog?.transmissions)
  const fuels = optionValues(catalog?.fuelTypes)
  const assemblies = optionValues(catalog?.assemblyTypes)
  // The model year's own choices for each specification, used when no variant is chosen or the variant leaves it open.
  const yearChoices = {
    engineCapacity: vehicleOptions?.engines || [],
    transmission: vehicleOptions?.transmissions?.length ? vehicleOptions.transmissions : transmissions,
    fuelType: vehicleOptions?.fuels?.length ? vehicleOptions.fuels : fuels,
    bodyType: vehicleOptions?.bodyTypes?.length ? vehicleOptions.bodyTypes : bodyTypes,
    assemblyType: vehicleOptions?.assemblies?.length ? vehicleOptions.assemblies : assemblies,
  }
  const variantChoices = variant ? {
    engineCapacity: variant.engineCapacities || [],
    transmission: variant.transmissions || [],
    fuelType: variant.fuelTypes || [],
    bodyType: variant.bodyType ? [variant.bodyType] : [],
    assemblyType: variant.assemblyTypes || [],
  } : {}
  const choicesFor = field => (variantChoices[field]?.length ? variantChoices[field] : yearChoices[field])
  // A specification the variant fixes to one value is shown but cannot be changed.
  const lockedByVariant = field => variantChoices[field]?.length === 1
  const engineOptions = choicesFor('engineCapacity')

  useEffect(() => {
    if (!identityReady || variant) return
    const engine = only(vehicleOptions?.engines)
    const transmission = only(vehicleOptions?.transmissions)
    const fuelType = only(vehicleOptions?.fuels)
    const bodyType = only(vehicleOptions?.bodyTypes)
    const assemblyType = only(vehicleOptions?.assemblies)
    if (!(engine || transmission || fuelType || bodyType || assemblyType)) return
    setForm(current => {
      const listedVariantChosen = current.variant && current.variant !== NOT_LISTED
      if (listedVariantChosen || JSON.stringify([current.make, current.model, current.year]) !== optionKey) return current
      return {
        ...current,
        engineCapacity: engine || current.engineCapacity,
        transmission: transmission || current.transmission,
        fuelType: fuelType || current.fuelType,
        bodyType: bodyType || current.bodyType,
        assemblyType: assemblyType || current.assemblyType,
      }
    })
  }, [identityReady, variant, vehicleOptions, optionKey])

  const chooseVariant = name => {
    const next = variants.find(item => item.name === name)
    // Each specification takes the one value the variant fixes, else the one value the model year has, else is cleared
    // for the customer to choose. "Not listed" (no variant) leaves only the model year's single values.
    const pick = (variantValues, yearValues) => only(next ? variantValues : []) || only(yearValues)
    setForm(current => ({
      ...current,
      variant: name,
      engineCapacity: pick(next?.engineCapacities, vehicleOptions?.engines),
      transmission: pick(next?.transmissions, vehicleOptions?.transmissions),
      fuelType: pick(next?.fuelTypes, vehicleOptions?.fuels),
      bodyType: pick(next?.bodyType ? [next.bodyType] : [], vehicleOptions?.bodyTypes),
      assemblyType: pick(next?.assemblyTypes, vehicleOptions?.assemblies),
    }))
    setFieldErrors(current => ({ ...current, variant: '' }))
  }

  const update = (key, value) => {
    setForm(current => ({ ...current, [key]: value }))
    setFieldErrors(current => ({ ...current, [key]: '' }))
  }

  const handlePredict = async event => {
    event.preventDefault()
    if (loading) return
    const validation = clientValidate(form, { variantRequired, variantChoices })
    if (Object.keys(validation).length) {
      setFieldErrors(validation)
      setError('Please correct the highlighted vehicle details.')
      focusFirstInvalidField(validation)
      return
    }
    setLoading(true)
    setError('')
    setFieldErrors({})
    try {
      const { data } = await api.post('/predict-price', {
        ...form,
        variant: form.variant === NOT_LISTED ? '' : form.variant,
        variantNotListed: form.variant === NOT_LISTED,
        year: Number(form.year),
        mileage: Number(form.mileage),
        engineCapacity: Number(form.engineCapacity),
      }, { timeout: 12_000 })
      setResult(data)
      setValuedYear(Number(form.year))
    } catch (requestError) {
      const responseErrors = requestError.response?.data?.errors || {}
      setFieldErrors(responseErrors)
      setError(
        requestError.code === 'ECONNABORTED'
          ? 'The valuation request timed out. Your details are still here; please try again.'
          : requestError.response?.data?.message || 'The valuation service is unavailable. Please try again later.',
      )
      focusFirstInvalidField(responseErrors)
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setForm({ ...initialForm, year: currentYear - 3 })
    setResult(null)
    setError('')
    setFieldErrors({})
  }

  const estimate = result?.predicted_price ?? result?.estimatedPrice ?? result?.estimatedMarketPrice ?? result?.predicted
  const range = result?.recommendedRange || result?.range || { low: result?.lowerRange, high: result?.upperRange }
  const factors = result?.importantFactors || result?.mainPricingFactors || []
  const disclaimer = 'Actual market value may vary based on condition and demand.'

  return (
    <div className="min-h-screen bg-[var(--ec-background)]">
      <Navbar />
      <section className="relative bg-[var(--ec-navy)] pt-[68px] md:pt-[100px] overflow-hidden">
        <div className="absolute inset-0 surface-grid opacity-50" />
        <div className="market-shell relative py-12 lg:py-16">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-blue-200"><Sparkles className="w-4 h-4" /> Smart price guidance</span>
            <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight mt-3">Estimate your car’s market value</h1>
            <p className="text-blue-100/75 text-base sm:text-lg leading-7 mt-4 max-w-2xl">Tell us about your vehicle to receive an estimated market price, expected range, and the key factors that shape its value.</p>
          </div>
        </div>
      </section>

      <main className="market-shell py-8 lg:py-12">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_410px] gap-6 items-start max-w-6xl mx-auto">
          <section className="card overflow-hidden">
            <div className="px-5 sm:px-7 py-5 border-b border-gray-100 flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center"><TrendingUp className="w-5 h-5 text-blue-700" /></div>
              <div>
                <h2 className="font-black text-gray-900">Vehicle details</h2>
              </div>
            </div>

            <form onSubmit={handlePredict} className="p-5 sm:p-7 space-y-7" noValidate>
              {error && <Alert tone="error">{error}</Alert>}
              {(metadataStatus === 'unavailable' || optionsFailed) && <Alert tone="error">Vehicle options could not be loaded. <button type="button" onClick={() => { setOptionsFailed(false); setLoadAttempt(value => value + 1) }} className="font-bold underline">Try again</button></Alert>}
              {metadataStatus === 'loading' && <div className="grid sm:grid-cols-2 gap-5"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>}

              <fieldset>
                <legend className="text-xs font-black uppercase tracking-[0.12em] text-gray-500 mb-4">Vehicle identity</legend>
                <div className="grid sm:grid-cols-2 gap-5">
                  <FormField label="Make" htmlFor="predict-make" required error={fieldErrors.make}>
                    <Select id="predict-make" value={form.make} error={fieldErrors.make} onChange={event => {
                      const make = event.target.value
                      setOptionResponse(null)
                      setForm(current => ({ ...current, make, model: '', year: '', variant: '', engineCapacity: '', transmission: '', fuelType: '', bodyType: '', assemblyType: '' }))
                      setFieldErrors(current => ({ ...current, make: '' }))
                    }}>
                      <option value="">Select make</option>
                      {makes.map(make => <option key={make}>{make}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Model" htmlFor="predict-model" required error={fieldErrors.model} hint={!form.make ? 'Select a make first.' : models.length ? 'Choose the exact model.' : 'No models are available for this make.'}>
                    <Select id="predict-model" value={form.model} error={fieldErrors.model} disabled={!form.make || !models.length} onChange={event => {
                      const model = event.target.value
                      setOptionResponse(null)
                      setForm(current => ({ ...current, model, year: '', variant: '', engineCapacity: '', transmission: '', fuelType: '', bodyType: '', assemblyType: '' }))
                      setFieldErrors(current => ({ ...current, model: '' }))
                    }}>
                      <option value="">Select model</option>
                      {models.map(model => <option key={model}>{model}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Model year" htmlFor="predict-year" required error={fieldErrors.year}>
                    <Select id="predict-year" required value={form.year} error={fieldErrors.year} disabled={!form.model} onChange={event => { setOptionResponse(null); setForm(current => ({ ...current, year: Number(event.target.value), variant: '', engineCapacity: '', transmission: '', fuelType: '', bodyType: '', assemblyType: '' })) }}><option value="">Select year</option>{years.map(year => <option key={year}>{year}</option>)}</Select>
                  </FormField>
                  <FormField label="Variant" htmlFor="predict-variant" required={variantRequired} error={fieldErrors.variant} hint={!identityReady ? 'Select a model year first.' : (!vehicleOptions ? 'Loading variants…' : (variantRequired ? 'Choose the variant that matches the vehicle.' : 'No variant list is available for this car.'))}>
                    {variantRequired ? (
                      <Select id="predict-variant" required value={form.variant} error={fieldErrors.variant} onChange={event => chooseVariant(event.target.value)}>
                        <option value="">Select variant</option>
                        {variants.map(item => <option key={item.name}>{item.name}</option>)}
                        <option value={NOT_LISTED}>My variant is not listed</option>
                      </Select>
                    ) : (
                      <Select id="predict-variant" value="" disabled><option value="">{identityReady && vehicleOptions ? 'No variant list' : 'Select variant'}</option></Select>
                    )}
                  </FormField>
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-xs font-black uppercase tracking-[0.12em] text-gray-500 mb-4">Vehicle specifications</legend>
                {!identityReady && <p className="text-sm text-gray-500 -mt-1 mb-4">Select a make, model, and year to view available specifications.</p>}
                <div className="grid sm:grid-cols-2 gap-5">
                  <FormField label="Engine (cc)" htmlFor="predict-engine" required error={fieldErrors.engineCapacity}>
                    {engineOptions.length ? (
                      <Select id="predict-engine" required value={form.engineCapacity} disabled={!identityReady || lockedByVariant('engineCapacity')} error={fieldErrors.engineCapacity} onChange={event => update('engineCapacity', event.target.value)}><option value="">Select engine</option>{engineOptions.map(item => <option key={item} value={item}>{item} cc</option>)}</Select>
                    ) : (
                      <Input id="predict-engine" {...numericInputProps(5)} required disabled={!identityReady} value={form.engineCapacity} error={fieldErrors.engineCapacity} placeholder="e.g. 1300" onChange={event => update('engineCapacity', digitsOnly(event.target.value, 5))} />
                    )}
                  </FormField>
                  <FormField label="Transmission" htmlFor="predict-transmission" error={fieldErrors.transmission}>
                    <Select id="predict-transmission" value={form.transmission} error={fieldErrors.transmission} disabled={!identityReady || lockedByVariant('transmission')} onChange={event => update('transmission', event.target.value)}><option value="">Not specified</option>{choicesFor('transmission').map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                  <FormField label="Fuel type" htmlFor="predict-fuel" error={fieldErrors.fuelType}>
                    <Select id="predict-fuel" value={form.fuelType} error={fieldErrors.fuelType} disabled={!identityReady || lockedByVariant('fuelType')} onChange={event => update('fuelType', event.target.value)}><option value="">Not specified</option>{choicesFor('fuelType').map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                  <FormField label="Body type" htmlFor="predict-body" error={fieldErrors.bodyType}>
                    <Select id="predict-body" value={form.bodyType} error={fieldErrors.bodyType} disabled={!identityReady || lockedByVariant('bodyType')} onChange={event => update('bodyType', event.target.value)}><option value="">Not specified</option>{choicesFor('bodyType').map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                  <FormField label="Assembly" htmlFor="predict-assembly" error={fieldErrors.assemblyType}>
                    <Select id="predict-assembly" value={form.assemblyType} error={fieldErrors.assemblyType} disabled={!identityReady || lockedByVariant('assemblyType')} onChange={event => update('assemblyType', event.target.value)}><option value="">Not specified</option>{choicesFor('assemblyType').map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-xs font-black uppercase tracking-[0.12em] text-gray-500 mb-4">Vehicle usage &amp; location</legend>
                <div className="grid sm:grid-cols-2 gap-5">
                  <FormField label="Mileage (km)" htmlFor="predict-mileage" required error={fieldErrors.mileage}>
                    <Input id="predict-mileage" {...numericInputProps(7)} required value={form.mileage} error={fieldErrors.mileage} onChange={event => update('mileage', digitsOnly(event.target.value, 7))} />
                  </FormField>
                  <FormField label="Declared condition" htmlFor="predict-condition">
                    <Select id="predict-condition" value={form.condition} onChange={event => update('condition', event.target.value)}>{['Excellent', 'Good', 'Fair', 'Needs Work', 'Unknown'].map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                  <FormField label="Listing city" htmlFor="predict-city">
                    <Select id="predict-city" value={form.city} onChange={event => update('city', event.target.value)}>{cities.map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                  <FormField label="Registration city" htmlFor="predict-registration">
                    <Select id="predict-registration" value={form.registrationCity} onChange={event => update('registrationCity', event.target.value)}>{registrationCities.map(item => <option key={item}>{item}</option>)}</Select>
                  </FormField>
                </div>
              </fieldset>

              <div className="flex flex-col-reverse sm:flex-row gap-3">
                <Button type="button" variant="outline" onClick={reset} disabled={loading}><RotateCcw className="w-4 h-4" /> Reset</Button>
                <Button type="submit" loading={loading} disabled={metadataStatus !== 'ready'} className="flex-1">{loading ? 'Generating valuation…' : <><Sparkles className="w-4 h-4" /> Generate valuation</>}</Button>
              </div>
            </form>
          </section>

          <aside className="space-y-5 lg:sticky lg:top-[116px]">
            {result ? (
              <section ref={resultRef} tabIndex={-1} aria-label="Valuation result" className="bg-white border border-blue-200 rounded-xl shadow-elevated overflow-hidden animate-scaleIn focus:outline-none print:shadow-none">
                <div className="bg-blue-950 px-5 py-5 text-white">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-blue-100/70">Expected Market Range</p>
                  <p className="text-2xl sm:text-3xl font-black mt-1">{formatMarketPkr(range?.low)} – {formatMarketPkr(range?.high)}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-gray-500">Estimated midpoint</p>
                  <p className="font-black text-gray-900 mt-1">{formatPkr(estimate)}</p>

                  {result.extrapolationWarnings?.length > 0 && <Alert tone="warning" className="mt-5">Some of these vehicle details are less common, so the final market value may vary more than usual.</Alert>}

                  {factors.length > 0 && <div className="mt-5">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-gray-500">Important Price Factors</p>
                    <ul className="space-y-2 mt-2">{factors.slice(0, 5).map((factor, index) => {
                      const label = factorLabelFor(factor, valuedYear)
                      return <li key={`${typeof factor === 'string' ? factor : factor.feature}-${index}`} className="flex gap-2 text-xs text-gray-600 leading-5"><CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />{label}</li>
                    })}</ul>
                  </div>}

                  <div className="flex gap-2 mt-5 text-[11px] text-gray-500 leading-5"><Info className="w-4 h-4 shrink-0 mt-0.5" /><span>{disclaimer}</span></div>
                  <div className="mt-5 print:hidden">
                    <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => window.print()}><Printer className="w-4 h-4" />Print</Button>
                  </div>
                  <Button as={Link} to="/sell-car" className="w-full mt-3 print:hidden">Sell this car <ArrowRight className="w-4 h-4" /></Button>
                </div>
              </section>
            ) : (
              <section className="card p-5">
                <div className="w-11 h-11 bg-blue-50 rounded-lg flex items-center justify-center"><TrendingUp className="w-5 h-5 text-blue-700" /></div>
                <h2 className="font-black text-gray-900 mt-4">Your valuation will appear here</h2>
                <p className="text-sm text-gray-500 leading-6 mt-2">Complete the vehicle form to see an estimated market price, expected range, and key price factors.</p>
              </section>
            )}
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  )
}
