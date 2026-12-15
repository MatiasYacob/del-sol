// #==========# CONTRATOS DEL MÓDULO ADMINISTRATIVO #==========#
export interface Employee {
  id: number;
  name: string;
  surname: string;
  document: number | null;
  phone: string | null;
}
export interface Account {
  id: number;
  username: string;
  roleId: number | null;
  role: string | null;
  employeeId: number | null;
  active: boolean;
  name: string | null;
  surname: string | null;
  document: number | null;
  phone: string | null;
}
export interface Role {
  id: number;
  description: string;
}
export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export type ApiRequest = <T>(path: string, options?: RequestInit) => Promise<T>;
