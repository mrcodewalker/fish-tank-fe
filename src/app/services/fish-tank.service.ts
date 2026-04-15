import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ChartDataPoint {
  timestamp: string;
  value: number;
}

export interface SystemControlResponse {
  id: number;
  controlType: string;
  isOn: boolean;
  updatedAt: string;
}

export interface SystemControlRequest {
  isOn: boolean;
}

export interface FeedingScheduleRequest {
  isEnabled: boolean;
  scheduleType: 'INTERVAL' | 'SPECIFIC_TIME';
  intervalValue?: string; // Format: HH:mm:ss
  scheduledDateTime?: string; // Format: dd/MM/yyyy HH:mm:ss
}

export interface FeedingScheduleResponse {
  id?: number;
  isEnabled: boolean;
  scheduleType: string;
  intervalValue?: string;
  scheduledDateTime?: string;
  lastFedAt?: string;
  lastFeedingTime?: string;
  nextFeedingTime?: string;
  updatedAt?: string;
}

export interface ShouldFeedResponse {
  shouldFeed: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class FishTankService {
  private baseUrl = 'https://fish.kolla.click/api/v1';

  constructor(private http: HttpClient) { }

  getTemperatureChart(startDate?: string, endDate?: string, hoursAgo?: number): Observable<ChartDataPoint[]> {
    let params = new HttpParams();
    if (startDate) params = params.set('startDate', startDate);
    if (endDate) params = params.set('endDate', endDate);
    if (hoursAgo) params = params.set('hoursAgo', hoursAgo.toString());
    
    return this.http.get<ChartDataPoint[]>(`${this.baseUrl}/temperature/chart`, { params });
  }

  getWaterLevelChart(startDate?: string, endDate?: string, hoursAgo?: number): Observable<ChartDataPoint[]> {
    let params = new HttpParams();
    if (startDate) params = params.set('startDate', startDate);
    if (endDate) params = params.set('endDate', endDate);
    if (hoursAgo) params = params.set('hoursAgo', hoursAgo.toString());
    
    return this.http.get<ChartDataPoint[]>(`${this.baseUrl}/water-level/chart`, { params });
  }

  getWaterQualityChart(startDate?: string, endDate?: string, hoursAgo?: number): Observable<ChartDataPoint[]> {
    let params = new HttpParams();
    if (startDate) params = params.set('startDate', startDate);
    if (endDate) params = params.set('endDate', endDate);
    if (hoursAgo) params = params.set('hoursAgo', hoursAgo.toString());
    
    return this.http.get<ChartDataPoint[]>(`${this.baseUrl}/water-quality/chart`, { params });
  }

  // System Control APIs
  getOxygenStatus(): Observable<SystemControlResponse> {
    return this.http.get<SystemControlResponse>(`${this.baseUrl}/system-control/oxygen`);
  }

  toggleOxygenSystem(isOn: boolean): Observable<SystemControlResponse> {
    return this.http.post<SystemControlResponse>(`${this.baseUrl}/system-control/oxygen`, { isOn });
  }

  getWaterDrainageStatus(): Observable<SystemControlResponse> {
    return this.http.get<SystemControlResponse>(`${this.baseUrl}/system-control/water-drainage`);
  }

  toggleWaterDrainage(isOn: boolean): Observable<SystemControlResponse> {
    return this.http.post<SystemControlResponse>(`${this.baseUrl}/system-control/water-drainage`, { isOn });
  }

  // Feeding APIs
  getFeedingSchedule(): Observable<FeedingScheduleResponse> {
    return this.http.get<FeedingScheduleResponse>(`${this.baseUrl}/feeding`);
  }

  getShouldFeed(): Observable<ShouldFeedResponse> {
    return this.http.get<ShouldFeedResponse>(`${this.baseUrl}/feeding/should-feed`);
  }

  updateFeedingSchedule(request: FeedingScheduleRequest): Observable<FeedingScheduleResponse> {
    return this.http.post<FeedingScheduleResponse>(`${this.baseUrl}/feeding/schedule`, request);
  }

  triggerFeeding(): Observable<FeedingScheduleResponse> {
    return this.http.post<FeedingScheduleResponse>(`${this.baseUrl}/feeding/trigger`, {});
  }
}

