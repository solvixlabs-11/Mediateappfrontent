import { apiClient } from "../../../api/client";

export interface MasterItemDto {
  id: number;
  type: string;
  code: string;
  name: string;
  description?: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface StateDto {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
}

export interface CityDto {
  id: number;
  state_id: number;
  code: string;
  name: string;
  is_active: boolean;
}

export interface AreaDto {
  id: number;
  city_id: number;
  name: string;
  pincode?: string | null;
  is_active: boolean;
}

export interface AreaLocationDto {
  id: number;
  name: string;
  pincode: string;
  city: string;
  district: string;
  state: string;
}

export interface BulkDropdownsDto {
  specializations: MasterItemDto[];
  customer_categories: MasterItemDto[];
  visit_priorities: MasterItemDto[];
  states: StateDto[];
  qualifications?: MasterItemDto[];
  doctor_types?: MasterItemDto[];
  store_types?: MasterItemDto[];
  distributor_types?: MasterItemDto[];
  credit_terms?: MasterItemDto[];
  zones?: MasterItemDto[];
  city_tiers?: MasterItemDto[];
  hospital_types?: MasterItemDto[];
  divisions?: MasterItemDto[];
  designations?: MasterItemDto[];
  customer_types?: MasterItemDto[];
  approval_statuses?: MasterItemDto[];
}

export const mastersApi = {
  getBulkDropdowns: async (): Promise<BulkDropdownsDto> => {
    const res = await apiClient.get<BulkDropdownsDto>("/api/v1/masters/bulk-dropdowns");
    return res.data;
  },

  listItems: async (type?: string): Promise<MasterItemDto[]> => {
    const res = await apiClient.get<MasterItemDto[]>("/api/v1/masters", {
      params: { type },
    });
    return res.data;
  },

  createItem: async (data: {
    type: string;
    code: string;
    name: string;
    description?: string;
    display_order?: number;
  }): Promise<MasterItemDto> => {
    const res = await apiClient.post<MasterItemDto>("/api/v1/masters", data);
    return res.data;
  },

  getStates: async (): Promise<StateDto[]> => {
    const res = await apiClient.get<StateDto[]>("/api/v1/masters/states");
    return res.data;
  },

  getCities: async (stateId?: number): Promise<CityDto[]> => {
    const res = await apiClient.get<CityDto[]>("/api/v1/masters/cities", {
      params: { state_id: stateId },
    });
    return res.data;
  },

  /** Areas joined with their real city and state names (no assumed region). */
  getAreasWithLocation: async (): Promise<AreaLocationDto[]> => {
    const [areas, cities, states] = await Promise.all([
      mastersApi.getAreas(),
      mastersApi.getCities(),
      mastersApi.getStates(),
    ]);
    const cityById = new Map(cities.map((c) => [c.id, c]));
    const stateById = new Map(states.map((st) => [st.id, st]));
    return areas.map((a) => {
      const city = cityById.get(a.city_id);
      const state = city ? stateById.get(city.state_id) : undefined;
      return {
        id: a.id,
        name: a.name,
        pincode: a.pincode ?? "",
        city: city?.name ?? "",
        district: city?.name ?? "",
        state: state?.name ?? "",
      };
    });
  },

  getAreas: async (cityId?: number): Promise<AreaDto[]> => {
    const res = await apiClient.get<AreaDto[]>("/api/v1/masters/areas", {
      params: { city_id: cityId },
    });
    return res.data;
  },
};
