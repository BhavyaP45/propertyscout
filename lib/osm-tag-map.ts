import type { FactorCategory, OsmTag } from "@/lib/types/processed-factors";

interface CategoryConfig {
  label: string;
  osm_tags: OsmTag[];
  search_radius_m: number;
}

export const CATEGORY_CONFIG: Record<FactorCategory, CategoryConfig> = {
  schools: {
    label: "Schools",
    osm_tags: [
      { key: "amenity", value: "school" },
      { key: "amenity", value: "kindergarten" },
    ],
    search_radius_m: 1500,
  },
  higher_education: {
    label: "Colleges & universities",
    osm_tags: [
      { key: "amenity", value: "college" },
      { key: "amenity", value: "university" },
    ],
    search_radius_m: 3000,
  },
  childcare: {
    label: "Childcare & daycares",
    osm_tags: [
      { key: "amenity", value: "childcare" },
      { key: "amenity", value: "kindergarten" },
    ],
    search_radius_m: 1000,
  },
  libraries: {
    label: "Libraries",
    osm_tags: [{ key: "amenity", value: "library" }],
    search_radius_m: 2000,
  },
  hospital: {
    label: "Hospitals",
    osm_tags: [{ key: "amenity", value: "hospital" }],
    search_radius_m: 5000,
  },
  clinic: {
    label: "Clinics & doctors",
    osm_tags: [
      { key: "amenity", value: "clinic" },
      { key: "amenity", value: "doctors" },
    ],
    search_radius_m: 2000,
  },
  pharmacy: {
    label: "Pharmacies",
    osm_tags: [{ key: "amenity", value: "pharmacy" }],
    search_radius_m: 1000,
  },
  dentist: {
    label: "Dentists",
    osm_tags: [{ key: "amenity", value: "dentist" }],
    search_radius_m: 2000,
  },
  supermarket: {
    label: "Supermarkets & grocery",
    osm_tags: [
      { key: "shop", value: "supermarket" },
      { key: "shop", value: "convenience" },
    ],
    search_radius_m: 1000,
  },
  restaurant: {
    label: "Restaurants & dining",
    osm_tags: [
      { key: "amenity", value: "restaurant" },
      { key: "amenity", value: "cafe" },
    ],
    search_radius_m: 1000,
  },
  fast_food: {
    label: "Fast food",
    osm_tags: [{ key: "amenity", value: "fast_food" }],
    search_radius_m: 1000,
  },
  pub_bar: {
    label: "Pubs & bars",
    osm_tags: [
      { key: "amenity", value: "pub" },
      { key: "amenity", value: "bar" },
    ],
    search_radius_m: 1000,
  },
  nightlife: {
    label: "Nightlife & entertainment",
    osm_tags: [
      { key: "amenity", value: "nightclub" },
      { key: "amenity", value: "theatre" },
      { key: "amenity", value: "cinema" },
    ],
    search_radius_m: 2000,
  },
  park: {
    label: "Parks & green space",
    osm_tags: [
      { key: "leisure", value: "park" },
      { key: "leisure", value: "garden" },
      { key: "leisure", value: "nature_reserve" },
    ],
    search_radius_m: 1000,
  },
  playground: {
    label: "Playgrounds",
    osm_tags: [{ key: "leisure", value: "playground" }],
    search_radius_m: 800,
  },
  dog_park: {
    label: "Dog parks",
    osm_tags: [{ key: "leisure", value: "dog_park" }],
    search_radius_m: 2000,
  },
  fitness: {
    label: "Gyms & fitness",
    osm_tags: [
      { key: "leisure", value: "fitness_centre" },
      { key: "leisure", value: "sports_centre" },
    ],
    search_radius_m: 2000,
  },
  swimming: {
    label: "Swimming pools",
    osm_tags: [
      { key: "leisure", value: "swimming_pool" },
      { key: "leisure", value: "water_park" },
    ],
    search_radius_m: 3000,
  },
  sports_pitch: {
    label: "Sports fields & courts",
    osm_tags: [{ key: "leisure", value: "pitch" }],
    search_radius_m: 1500,
  },
  bus_stop: {
    label: "Bus stops",
    osm_tags: [
      { key: "highway", value: "bus_stop" },
      { key: "public_transport", value: "platform" },
    ],
    search_radius_m: 500,
  },
  train_station: {
    label: "Train & subway stations",
    osm_tags: [
      { key: "railway", value: "station" },
      { key: "railway", value: "halt" },
    ],
    search_radius_m: 3000,
  },
  cycling: {
    label: "Cycling infrastructure",
    osm_tags: [{ key: "highway", value: "cycleway" }],
    search_radius_m: 1000,
  },
  place_of_worship: {
    label: "Places of worship",
    osm_tags: [{ key: "amenity", value: "place_of_worship" }],
    search_radius_m: 2000,
  },
  bank_atm: {
    label: "Banks & ATMs",
    osm_tags: [
      { key: "amenity", value: "bank" },
      { key: "amenity", value: "atm" },
    ],
    search_radius_m: 1000,
  },
  post_office: {
    label: "Post offices",
    osm_tags: [{ key: "amenity", value: "post_office" }],
    search_radius_m: 2000,
  },
  fuel: {
    label: "Gas stations",
    osm_tags: [{ key: "amenity", value: "fuel" }],
    search_radius_m: 2000,
  },
  parking: {
    label: "Parking",
    osm_tags: [{ key: "amenity", value: "parking" }],
    search_radius_m: 500,
  },
  ev_charging: {
    label: "EV charging stations",
    osm_tags: [{ key: "amenity", value: "charging_station" }],
    search_radius_m: 2000,
  },
  community_centre: {
    label: "Community centres",
    osm_tags: [
      { key: "amenity", value: "community_centre" },
      { key: "amenity", value: "social_facility" },
    ],
    search_radius_m: 2000,
  },
};
