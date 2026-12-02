import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/api.js'
import PricePredictorPage from './PricePredictorPage.jsx'

vi.mock('../api/api.js', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../components/Navbar.jsx', () => ({ default: () => <nav aria-label="Main navigation" /> }))
vi.mock('../components/Footer.jsx', () => ({ default: () => <footer /> }))

describe('PricePredictorPage', () => {
  // What /api/vehicle-options knows: per make, model and year, the year's own specification choices and, where the
  // listings support one, a variant list whose values fix or limit each specification.
  const hatchback = { fuelTypes: ['Petrol'], assemblyTypes: ['Local'], bodyType: 'Hatchback' }
  const vehicles = {
    'Suzuki|Cultus|2021': {
      engines: [1000, 998], transmissions: ['Manual', 'Auto'], fuels: ['Petrol'], bodyTypes: ['Hatchback'], assemblies: ['Local'],
      variants: [
        { name: 'VXR', engineCapacities: [998], transmissions: ['Manual'], ...hatchback },
        { name: 'VXL', engineCapacities: [998], transmissions: ['Manual'], ...hatchback },
        { name: 'VXL AGS', engineCapacities: [998], transmissions: ['Auto'], ...hatchback },
      ],
    },
    'Suzuki|Cultus|2022': {
      engines: [998], transmissions: ['Manual', 'Auto'], fuels: ['Petrol'], bodyTypes: ['Hatchback'], assemblies: ['Local'],
      variants: [{ name: 'VXL', engineCapacities: [998], transmissions: ['Manual'], ...hatchback }],
    },
    'Suzuki|Cultus|2017': {
      engines: [998], transmissions: ['Manual'], fuels: ['Petrol'], bodyTypes: ['Hatchback'], assemblies: ['Local'], variants: [],
    },
    'Toyota|Corolla|2022': {
      engines: [1598, 1798, 1800, 1300], transmissions: ['Auto', 'Manual'], fuels: ['Petrol', 'Hybrid'], bodyTypes: ['Sedan'], assemblies: ['Local', 'Imported'],
      variants: [
        { name: 'Altis Grande X CVT-i 1.8', engineCapacities: [1798, 1800], transmissions: ['Auto'], fuelTypes: ['Petrol'], assemblyTypes: [], bodyType: 'Sedan' },
        { name: 'Altis X Manual 1.6', engineCapacities: [1598], transmissions: ['Manual'], fuelTypes: [], assemblyTypes: [], bodyType: 'Sedan' },
      ],
    },
    'Hyundai|Tucson|2021': {
      engines: [1999], transmissions: ['Auto'], fuels: ['Petrol'], bodyTypes: ['Suv'], assemblies: ['Imported'], variants: [],
    },
  }
  const keys = Object.keys(vehicles).map(key => key.split('|'))

  // What /predict-price/options returns: the lists the form is built from.
  const serverCatalog = {
    available: true,
    inputCatalog: {
      listingCities: ['Islamabad', 'Rawalpindi', 'Lahore', 'Karachi', 'Other'],
      registrationCities: ['Islamabad', 'Rawalpindi', 'Lahore', 'Karachi', 'Other'],
      bodyTypes: ['Hatchback', 'Sedan', 'SUV', 'Crossover', 'Pickup', 'Van', 'Unknown'],
      transmissions: ['Auto', 'Manual'],
      fuelTypes: ['Petrol', 'Diesel', 'CNG', 'Hybrid'],
      assemblyTypes: ['Local', 'Imported', 'Unknown'],
    },
  }

  const optionsFor = params => {
    const make = params?.make
    const model = params?.model
    const record = vehicles[`${make}|${model}|${params?.year}`]
    const known = keys.some(([itemMake, itemModel]) => itemMake === make && itemModel === model)
    return {
      makes: [...new Set(keys.map(([itemMake]) => itemMake))],
      models: !make ? [] : [...new Set(keys.filter(([itemMake]) => itemMake === make).map(([, itemModel]) => itemModel))],
      years: keys.filter(([itemMake, itemModel]) => itemMake === make && itemModel === model).map(([, , year]) => Number(year)),
      variants: record?.variants || [],
      engines: record?.engines || [], transmissions: record?.transmissions || [], fuels: record?.fuels || [], bodyTypes: record?.bodyTypes || [], assemblies: record?.assemblies || [],
      coverageLevel: record?.variants.length ? 'variants' : (known ? 'dataset' : 'unsupported'),
      supported: known,
    }
  }
  beforeEach(() => {
    vi.clearAllMocks()
    api.get.mockImplementation((url, config) => Promise.resolve({ data: url === '/vehicle-options' ? optionsFor(config?.params) : serverCatalog }))
  })

  const chooseVehicle = async (make, model, year) => {
    fireEvent.change(await screen.findByLabelText(/^Make/), { target: { value: make } })
    await waitFor(() => expect(screen.getByLabelText(/^Model\s*\*$/)).not.toBeDisabled())
    fireEvent.change(screen.getByLabelText(/^Model\s*\*$/), { target: { value: model } })
    await waitFor(() => expect(screen.getByLabelText(/^Model year/)).not.toBeDisabled())
    fireEvent.change(screen.getByLabelText(/^Model year/), { target: { value: String(year) } })
  }
  const listedVariant = () => screen.findByLabelText(/^Variant\s*\*$/)
  const selectCultus = async (variant = 'VXR') => {
    await chooseVehicle('Suzuki', 'Cultus', 2021)
    fireEvent.change(await listedVariant(), { target: { value: variant } })
  }
  const submit = () => fireEvent.click(screen.getByRole('button', { name: /generate valuation/i }))

  it('submits vehicle data and presents a customer-focused valuation', async () => {
    api.post.mockResolvedValue({ data: {
      predicted_price: 4500000,
      estimatedMarketPrice: 4500000,
      recommendedRange: { low: 4200000, high: 4800000 },
      confidence: .62,
      confidenceDetails: { level: 'medium', explanation: 'Based on comparable coverage.' },
      comparableVehicleCount: 8,
      marketDemand: 'moderate listing activity',
      mainPricingFactors: ['Vehicle age: 0 years'],
      datasetReferenceYear: 2022,
      modelVersion: 'trained-test-model', isFallback: false,
    } })
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await selectCultus()
    submit()
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      '/predict-price',
      expect.objectContaining({ make: 'Suzuki', model: 'Cultus', year: 2021, variant: 'VXR', variantNotListed: false, engineCapacity: 998, transmission: 'Manual', fuelType: 'Petrol', bodyType: 'Hatchback', assemblyType: 'Local' }),
      expect.objectContaining({ timeout: 12000 }),
    ))
    expect(await screen.findByText('Expected Market Range')).toBeInTheDocument()
    expect(screen.getByText('PKR 42.0 Lacs – PKR 48.0 Lacs')).toBeInTheDocument()
    expect(screen.getByText('Estimated midpoint')).toBeInTheDocument()
    expect(screen.getByText('PKR 4,500,000')).toBeInTheDocument()
    // The model's own age figure (relative to its dataset year) is shown as the model year the customer entered.
    expect(screen.getByText('Model year: 2021')).toBeInTheDocument()
    expect(screen.queryByText(/Vehicle age/i)).not.toBeInTheDocument()
    expect(screen.getByText('Actual market value may vary based on condition and demand.')).toBeInTheDocument()
    // Internal modelling details are not shown to customers.
    expect(screen.queryByText(/Model reference year|dataset year|historical dataset/i)).not.toBeInTheDocument()
    expect(screen.queryByText('Comparable fallback')).not.toBeInTheDocument()
    expect(screen.queryByText(/cleaned records/i)).not.toBeInTheDocument()
  })

  it('ignores a late options response for an earlier vehicle selection', async () => {
    let resolveInitialOptions
    api.get.mockImplementation((url, config) => {
      if (url !== '/vehicle-options') return Promise.resolve({ data: { available: true, inputCatalog: { makes: [{ make: 'Toyota' }] } } })
      if (!config?.params?.make) return new Promise(resolve => { resolveInitialOptions = resolve })
      return Promise.resolve({ data: optionsFor(config.params) })
    })
    api.post.mockResolvedValue({ data: { estimatedPrice: 6092000, recommendedRange: { low: 5600000, high: 6600000 } } })
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)

    await waitFor(() => expect(screen.getByRole('option', { name: 'Toyota' })).toBeInTheDocument())
    await chooseVehicle('Toyota', 'Corolla', 2022)
    fireEvent.change(await listedVariant(), { target: { value: 'Altis X Manual 1.6' } })

    await act(async () => { resolveInitialOptions({ data: optionsFor({}) }) })
    expect(screen.getByLabelText(/^Variant\s*\*$/)).toHaveValue('Altis X Manual 1.6')
    expect(screen.getByLabelText(/^Engine/)).toHaveValue('1598')
  })

  it('requires a listed variant, offers "My variant is not listed" last, and has no text box for it', async () => {
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await chooseVehicle('Suzuki', 'Cultus', 2021)
    const variant = await listedVariant()
    expect(variant).toBeRequired()
    expect(variant.tagName).toBe('SELECT')
    const options = [...variant.querySelectorAll('option')].map(option => option.textContent)
    expect(options).toEqual(['Select variant', 'VXR', 'VXL', 'VXL AGS', 'My variant is not listed'])

    submit()
    expect(await screen.findByText('Select your variant, or choose "My variant is not listed".')).toBeInTheDocument()
    expect(variant).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(variant).toHaveFocus())
    expect(api.post).not.toHaveBeenCalled()
  })

  it('fills and locks the specifications a variant fixes', async () => {
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await selectCultus('VXL AGS')
    expect(screen.getByLabelText(/^Engine/)).toHaveValue('998')
    expect(screen.getByLabelText(/^Engine/)).toBeDisabled()
    expect(screen.getByLabelText(/^Transmission/)).toHaveValue('Auto')
    expect(screen.getByLabelText(/^Transmission/)).toBeDisabled()
    expect(screen.getByLabelText(/^Fuel type/)).toHaveValue('Petrol')
    expect(screen.getByLabelText(/^Body type/)).toHaveValue('Hatchback')
    expect(screen.getByLabelText(/^Assembly/)).toHaveValue('Local')
  })

  it('limits a specification to the values the variant comes in, and requires a choice', async () => {
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await chooseVehicle('Toyota', 'Corolla', 2022)
    fireEvent.change(await listedVariant(), { target: { value: 'Altis Grande X CVT-i 1.8' } })
    const engine = screen.getByLabelText(/^Engine/)
    expect(engine).not.toBeDisabled()
    expect([...engine.querySelectorAll('option')].map(option => option.value)).toEqual(['', '1798', '1800'])

    submit()
    expect(await screen.findByText('Select the engine capacity for this variant.')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.change(engine, { target: { value: '1800' } })
    submit()
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/predict-price', expect.objectContaining({ variant: 'Altis Grande X CVT-i 1.8', engineCapacity: 1800 }), expect.anything()))
  })

  it('offers the model year choices for a specification the variant leaves open', async () => {
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await chooseVehicle('Toyota', 'Corolla', 2022)
    fireEvent.change(await listedVariant(), { target: { value: 'Altis X Manual 1.6' } })
    const fuel = screen.getByLabelText(/^Fuel type/)
    expect(fuel).not.toBeDisabled()
    expect([...fuel.querySelectorAll('option')].map(option => option.value)).toEqual(['', 'Petrol', 'Hybrid'])
    const assembly = screen.getByLabelText(/^Assembly/)
    expect([...assembly.querySelectorAll('option')].map(option => option.value)).toEqual(['', 'Local', 'Imported'])
  })

  it('"My variant is not listed" opens the model year choices and says so to the server', async () => {
    api.post.mockResolvedValue({ data: { estimatedPrice: 3000000, recommendedRange: { low: 2800000, high: 3200000 } } })
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await chooseVehicle('Suzuki', 'Cultus', 2021)
    fireEvent.change(await listedVariant(), { target: { value: 'VXR' } })
    expect(screen.getByLabelText(/^Engine/)).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^Variant\s*\*$/), { target: { value: '__not_listed__' } })
    const engine = screen.getByLabelText(/^Engine/)
    expect(engine).not.toBeDisabled()
    expect([...engine.querySelectorAll('option')].map(option => option.value)).toEqual(['', '1000', '998'])
    fireEvent.change(engine, { target: { value: '1000' } })
    fireEvent.change(screen.getByLabelText(/^Transmission/), { target: { value: 'Auto' } })
    submit()
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/predict-price', expect.objectContaining({ variant: '', variantNotListed: true, engineCapacity: 1000, transmission: 'Auto' }), expect.anything()))
  })

  it('says when a car has no variant list, with no text box to type one', async () => {
    api.post.mockResolvedValue({ data: { estimatedPrice: 8079000, lowerRange: 7600000, upperRange: 8558000 } })
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await chooseVehicle('Hyundai', 'Tucson', 2021)
    await waitFor(() => expect(screen.getByLabelText(/^Engine/)).toHaveValue('1999'))
    const variant = screen.getByLabelText(/^Variant$/)
    expect(variant).toBeDisabled()
    expect(variant).not.toBeRequired()
    expect(screen.getByText('No variant list is available for this car.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Variant/ })).not.toBeInTheDocument()
    submit()
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/predict-price', expect.objectContaining({ make: 'Hyundai', model: 'Tucson', variant: '', variantNotListed: false, engineCapacity: 1999 }), expect.anything()))
  })

  it('switches between the variant list and the no-list field when the year changes', async () => {
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await selectCultus('VXL')
    await act(async () => { fireEvent.change(screen.getByLabelText(/^Model year/), { target: { value: '2017' } }) })
    await waitFor(() => expect(screen.getByLabelText(/^Variant$/)).toBeDisabled())
    expect(screen.getByText('No variant list is available for this car.')).toBeInTheDocument()
    await act(async () => { fireEvent.change(screen.getByLabelText(/^Model year/), { target: { value: '2021' } }) })
    const variant = await listedVariant()
    expect(variant).toHaveValue('')
    expect(variant).toBeRequired()
  })

  it('clears dependent vehicle data when identity selections change', async () => {
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await selectCultus('VXL AGS')
    expect(screen.getByLabelText(/^Engine/)).toHaveValue('998')

    await act(async () => {
      fireEvent.change(screen.getByLabelText(/^Model year/), { target: { value: '2022' } })
    })
    expect(screen.getByLabelText(/^Variant/)).toHaveValue('')
    expect(screen.getByLabelText(/^Transmission/)).toHaveValue('')

    await act(async () => {
      fireEvent.change(screen.getByLabelText(/^Make/), { target: { value: '' } })
    })
    expect(screen.getByLabelText(/^Model\s*\*$/)).toHaveValue('')
    expect(screen.getByLabelText(/^Model year/)).toHaveValue('')
    expect(screen.getByLabelText(/^Fuel type/)).toHaveValue('')
    expect(screen.getByLabelText(/^Body type/)).toHaveValue('')
    expect(screen.getByLabelText(/^Assembly/)).toHaveValue('')
  })

  it('shows the server\'s field errors on the fields and focuses the first', async () => {
    api.post.mockRejectedValue({ response: { data: { message: 'Please correct the vehicle configuration.', errors: { variant: 'This variant is not listed for the selected model year.' } } } })
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await selectCultus('VXR')
    submit()
    expect(await screen.findByText('Please correct the vehicle configuration.')).toBeInTheDocument()
    expect(screen.getByText('This variant is not listed for the selected model year.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/^Variant\s*\*$/)).toHaveFocus())
  })

  it('moves focus to the variant when the server faults a specification the variant locks', async () => {
    api.post.mockRejectedValue({ response: { data: { message: 'Please correct the vehicle configuration.', errors: { engineCapacity: 'Engine capacity does not match the selected variant.' } } } })
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    await selectCultus('VXR')
    expect(screen.getByLabelText(/^Engine/)).toBeDisabled()
    submit()
    expect(await screen.findByText('Engine capacity does not match the selected variant.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/^Variant\s*\*$/)).toHaveFocus())
  })

  it('says so and offers a retry when the vehicle options cannot be loaded, instead of guessing its own lists', async () => {
    api.get.mockImplementation(url => (url === '/vehicle-options' ? Promise.resolve({ data: optionsFor({}) }) : Promise.reject(new Error('down'))))
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    expect(await screen.findByText(/Vehicle options could not be loaded/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /generate valuation/i })).toBeDisabled()

    api.get.mockImplementation((url, config) => Promise.resolve({ data: url === '/vehicle-options' ? optionsFor(config?.params) : serverCatalog }))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText(/Vehicle options could not be loaded/)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /generate valuation/i })).toBeEnabled()
  })

  it('treats an options response that is not marked available as unavailable', async () => {
    api.get.mockImplementation(url => Promise.resolve({ data: url === '/vehicle-options' ? optionsFor({}) : { available: false } }))
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    expect(await screen.findByText(/Vehicle options could not be loaded/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /generate valuation/i })).toBeDisabled()
  })

  it('reports a failed vehicle list too', async () => {
    api.get.mockImplementation(url => (url === '/vehicle-options' ? Promise.reject(new Error('down')) : Promise.resolve({ data: serverCatalog })))
    render(<MemoryRouter><PricePredictorPage /></MemoryRouter>)
    expect(await screen.findByText(/Vehicle options could not be loaded/)).toBeInTheDocument()
  })
})
