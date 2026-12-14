import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { LayoutJson } from './path-utils';

export interface LayoutSummary {
  id: number;
  title: string;
  date: string;
  start_time?: string;
  end_time?: string;
}

export interface LayoutRecord extends LayoutSummary {
  layout: LayoutJson;
}

export interface LayoutInput {
  title: string;
  date: string;
  layout: LayoutJson;
}

@Injectable({ providedIn: 'root' })
export class LayoutApiService {
  private readonly base = '/api/layouts';

  constructor(private http: HttpClient) {}

  list(): Observable<LayoutSummary[]> {
    return this.http.get<LayoutSummary[]>(this.base);
  }

  get(id: number): Observable<LayoutRecord> {
    return this.http.get<LayoutRecord>(`${this.base}/${id}`);
  }

  create(input: LayoutInput): Observable<LayoutRecord> {
    return this.http.post<LayoutRecord>(this.base, input);
  }

  update(id: number, input: LayoutInput): Observable<LayoutRecord> {
    return this.http.put<LayoutRecord>(`${this.base}/${id}`, input);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }

}
