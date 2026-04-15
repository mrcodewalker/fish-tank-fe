import { Component, OnInit, OnDestroy, AfterViewInit, ViewChild, ElementRef } from '@angular/core';
import { Chart, ChartConfiguration, ChartType, registerables } from 'chart.js';
import { FishTankService, ChartDataPoint } from '../../services/fish-tank.service';
import { interval, Subscription, forkJoin } from 'rxjs';
import { ConfirmationService, MessageService } from 'primeng/api';

Chart.register(...registerables);

type ChartTypeOption = 'line' | 'bar' | 'doughnut' | 'pie';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('temperatureChart') temperatureChartRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('waterLevelChart') waterLevelChartRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('waterQualityChart') waterQualityChartRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('combinedChart') combinedChartRef!: ElementRef<HTMLCanvasElement>;

  currentTemperature: number = 0;
  currentWaterLevel: number = 0;
  currentWaterQuality: number = 0;

  temperatureChart: Chart | null = null;
  waterLevelChart: Chart | null = null;
  waterQualityChart: Chart | null = null;
  combinedChart: Chart | null = null;

  startDate: Date | null = null;
  endDate: Date | null = null;
  hoursAgo: number = 24; // Default to 24 hours
  
  // Store last used search params to persist them
  private lastSearchParams: {
    startDate: Date | null;
    endDate: Date | null;
    hoursAgo: number | null;
  } = {
    startDate: null,
    endDate: null,
    hoursAgo: null
  };

  // Real-time clock
  currentDateTime: string = '';
  private clockSubscription: Subscription | null = null;

  // System Control
  oxygenStatus: { isOn: boolean; updatedAt: string } | null = null;
  waterDrainageStatus: { isOn: boolean; updatedAt: string } | null = null;
  
  // Temporary display states for switches (to prevent immediate toggle)
  oxygenDisplayState: boolean = false;
  waterDrainageDisplayState: boolean = false;
  feedingDisplayState: boolean = false;
  
  // Feeding
  feedingSchedule: { isEnabled: boolean; scheduleType: string; intervalValue?: string; scheduledDateTime?: string; lastFedAt?: string; nextFeedingTime?: string } | null = null;
  feedingScheduleType: 'INTERVAL' | 'SPECIFIC_TIME' = 'INTERVAL';
  feedingIntervalValue: string | null = null; // Will be set from API response, null initially to allow selecting 15s
  feedingScheduledTime: Date | null = null;
  selectedIntervalValue: string | null = null; // Temporary storage for selected value to prevent race condition
  
  // Interval dropdown options
  intervalOptions = [
    { label: '15 giây', value: '00:00:15' },
    { label: '30 giây', value: '00:00:30' },
    { label: '1 phút', value: '00:01:00' },
    { label: '2 phút', value: '00:02:00' },
    { label: '1 giờ', value: '01:00:00' },
    { label: '2 giờ', value: '02:00:00' },
    { label: '5 giờ', value: '05:00:00' },
    { label: '12 giờ', value: '12:00:00' },
    { label: '24 giờ', value: '24:00:00' }
  ];
  
  // Feeding countdown
  countdownTime: string = '00:00:00';
  countdownSeconds: number = 0;
  countdownStatus: 'counting' | 'passed' | 'no_schedule' = 'no_schedule';
  private countdownSubscription: Subscription | null = null;
  
  private oxygenStatusSubscription: Subscription | null = null;
  private waterDrainageStatusSubscription: Subscription | null = null;
  private feedingScheduleSubscription: Subscription | null = null;

  // Chart type options
  chartTypeOptions = [
    { label: 'Đường (Line)', value: 'line' },
    { label: 'Cột (Bar)', value: 'bar' },
    { label: 'Tròn (Doughnut)', value: 'doughnut' },
    { label: 'Bánh (Pie)', value: 'pie' }
  ];

  temperatureChartType: ChartTypeOption = 'line';
  waterLevelChartType: ChartTypeOption = 'line';
  waterQualityChartType: ChartTypeOption = 'line';
  combinedChartType: ChartTypeOption = 'line';

  // Data storage
  temperatureData: ChartDataPoint[] = [];
  waterLevelData: ChartDataPoint[] = [];
  waterQualityData: ChartDataPoint[] = [];

  // Assessment data
  overallAssessment: {
    status: 'excellent' | 'good' | 'warning' | 'critical';
    message: string;
    details: Array<{ label: string; status: string; message: string; icon: string }>;
  } = {
    status: 'good',
    message: 'Hệ thống đang hoạt động bình thường',
    details: []
  };

  private temperatureSubscription: Subscription | null = null;
  private chartUpdateSubscription: Subscription | null = null;

  constructor(
    private fishTankService: FishTankService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService
  ) {}

  ngOnInit(): void {
    // Load saved filter params from localStorage
    this.loadFilterParamsFromLocalStorage();
    
    // Initialize clock
    this.updateClock();
    // Update clock every second
    this.clockSubscription = interval(1000).subscribe(() => {
      this.updateClock();
    });
    // Update current values every 2 seconds
    this.temperatureSubscription = interval(2000).subscribe(() => {
      this.updateCurrentTemperature();
      this.updateCurrentWaterLevel();
      this.updateCurrentWaterQuality();
    });
    // Update system control status every 2 seconds
    this.updateOxygenStatus();
    this.oxygenStatusSubscription = interval(2000).subscribe(() => {
      this.updateOxygenStatus();
    });
    this.updateWaterDrainageStatus();
    this.waterDrainageStatusSubscription = interval(2000).subscribe(() => {
      this.updateWaterDrainageStatus();
    });
    // Update feeding schedule every 2 seconds
    this.updateFeedingSchedule();
    this.feedingScheduleSubscription = interval(2000).subscribe(() => {
      this.updateFeedingSchedule();
    });
    // Start countdown timer
    this.startCountdown();
    // Update charts every 30 seconds
    this.chartUpdateSubscription = interval(30000).subscribe(() => {
      this.loadCharts();
    });
  }

  ngAfterViewInit(): void {
    // Load charts after view is initialized so ViewChild references are available
    this.loadCharts();
  }

  ngOnDestroy(): void {
    if (this.clockSubscription) {
      this.clockSubscription.unsubscribe();
    }
    if (this.temperatureSubscription) {
      this.temperatureSubscription.unsubscribe();
    }
    if (this.chartUpdateSubscription) {
      this.chartUpdateSubscription.unsubscribe();
    }
    if (this.oxygenStatusSubscription) {
      this.oxygenStatusSubscription.unsubscribe();
    }
    if (this.waterDrainageStatusSubscription) {
      this.waterDrainageStatusSubscription.unsubscribe();
    }
    if (this.feedingScheduleSubscription) {
      this.feedingScheduleSubscription.unsubscribe();
    }
    if (this.countdownSubscription) {
      this.countdownSubscription.unsubscribe();
    }
    if (this.temperatureChart) {
      this.temperatureChart.destroy();
    }
    if (this.waterLevelChart) {
      this.waterLevelChart.destroy();
    }
    if (this.waterQualityChart) {
      this.waterQualityChart.destroy();
    }
    if (this.combinedChart) {
      this.combinedChart.destroy();
    }
  }

  updateClock(): void {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    this.currentDateTime = `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  }

  updateCurrentTemperature(): void {
    // Use hoursAgo from localStorage (default 24), not hardcoded 1
    const hoursAgoParam = (this.hoursAgo && this.hoursAgo >= 1) ? this.hoursAgo : 24;
    this.fishTankService.getTemperatureChart(undefined, undefined, hoursAgoParam).subscribe({
      next: (data) => {
        if (data && data.length > 0) {
          this.currentTemperature = data[data.length - 1].value;
          this.assessOverallStatus();
        }
      },
      error: (error) => {
        console.error('Error fetching current temperature:', error);
      }
    });
  }

  updateCurrentWaterLevel(): void {
    // Use hoursAgo from localStorage (default 24), not hardcoded 1
    const hoursAgoParam = (this.hoursAgo && this.hoursAgo >= 1) ? this.hoursAgo : 24;
    this.fishTankService.getWaterLevelChart(undefined, undefined, hoursAgoParam).subscribe({
      next: (data) => {
        if (data && data.length > 0) {
          this.currentWaterLevel = data[data.length - 1].value;
          this.assessOverallStatus();
        }
      },
      error: (error) => {
        console.error('Error fetching current water level:', error);
      }
    });
  }

  updateCurrentWaterQuality(): void {
    // Use hoursAgo from localStorage (default 24), not hardcoded 1
    const hoursAgoParam = (this.hoursAgo && this.hoursAgo >= 1) ? this.hoursAgo : 24;
    this.fishTankService.getWaterQualityChart(undefined, undefined, hoursAgoParam).subscribe({
      next: (data) => {
        if (data && data.length > 0) {
          this.currentWaterQuality = data[data.length - 1].value;
          this.assessOverallStatus();
        }
      },
      error: (error) => {
        console.error('Error fetching current water quality:', error);
      }
    });
  }

  assessOverallStatus(): void {
    const details: Array<{ label: string; status: string; message: string; icon: string }> = [];
    let criticalCount = 0;
    let warningCount = 0;

    // Assess Temperature (Ideal: 24-28°C for tropical fish)
    const tempStatus = this.assessTemperature(this.currentTemperature);
    details.push({
      label: 'Nhiệt độ',
      status: tempStatus.status,
      message: tempStatus.message,
      icon: 'pi-sun'
    });
    if (tempStatus.status === 'critical') criticalCount++;
    else if (tempStatus.status === 'warning') warningCount++;

    // Assess Water Level (Assuming ideal range: 15-25 cm, adjust based on your tank)
    const levelStatus = this.assessWaterLevel(this.currentWaterLevel);
    details.push({
      label: 'Mực nước',
      status: levelStatus.status,
      message: levelStatus.message,
      icon: 'pi-chart-line'
    });
    if (levelStatus.status === 'critical') criticalCount++;
    else if (levelStatus.status === 'warning') warningCount++;

    // Assess Water Quality (TDS/PPM - Ideal: 0-50 ppm excellent, 50-150 ppm good, 150-300 ppm acceptable, >300 ppm poor)
    const qualityStatus = this.assessWaterQuality(this.currentWaterQuality);
    details.push({
      label: 'Chất lượng nước',
      status: qualityStatus.status,
      message: qualityStatus.message,
      icon: 'pi-check-circle'
    });
    if (qualityStatus.status === 'critical') criticalCount++;
    else if (qualityStatus.status === 'warning') warningCount++;

    // Determine overall status
    let overallStatus: 'excellent' | 'good' | 'warning' | 'critical';
    let overallMessage: string;

    if (criticalCount > 0) {
      overallStatus = 'critical';
      overallMessage = 'Cảnh báo: Có vấn đề nghiêm trọng cần xử lý ngay!';
    } else if (warningCount > 0) {
      overallStatus = 'warning';
      overallMessage = 'Chú ý: Một số chỉ số cần được theo dõi và điều chỉnh';
    } else if (details.every(d => d.status === 'excellent')) {
      overallStatus = 'excellent';
      overallMessage = 'Tuyệt vời: Tất cả chỉ số đều ở mức lý tưởng!';
    } else {
      overallStatus = 'good';
      overallMessage = 'Tốt: Hệ thống đang hoạt động bình thường';
    }

    this.overallAssessment = {
      status: overallStatus,
      message: overallMessage,
      details: details
    };
  }

  assessTemperature(temp: number): { status: string; message: string } {
    if (temp >= 24 && temp <= 28) {
      return { status: 'excellent', message: `Nhiệt độ ${temp.toFixed(1)}°C - Mức lý tưởng cho cá nhiệt đới` };
    } else if ((temp >= 22 && temp < 24) || (temp > 28 && temp <= 30)) {
      return { status: 'warning', message: `Nhiệt độ ${temp.toFixed(1)}°C - Nằm ngoài khoảng tối ưu, cần theo dõi` };
    } else if (temp < 22 || temp > 30) {
      return { status: 'critical', message: `Nhiệt độ ${temp.toFixed(1)}°C - Nguy hiểm! Cần điều chỉnh ngay` };
    } else {
      return { status: 'good', message: `Nhiệt độ ${temp.toFixed(1)}°C - Ở mức chấp nhận được` };
    }
  }

  assessWaterLevel(level: number): { status: string; message: string } {
    // Adjust these thresholds based on your tank specifications
    const idealMin = 15;
    const idealMax = 25;
    const warningMin = 10;
    const warningMax = 30;

    if (level >= idealMin && level <= idealMax) {
      return { status: 'excellent', message: `Mực nước ${level.toFixed(1)} cm - Ở mức lý tưởng` };
    } else if ((level >= warningMin && level < idealMin) || (level > idealMax && level <= warningMax)) {
      return { status: 'warning', message: `Mực nước ${level.toFixed(1)} cm - Cần bổ sung hoặc giảm nước` };
    } else if (level < warningMin || level > warningMax) {
      return { status: 'critical', message: `Mực nước ${level.toFixed(1)} cm - Nguy hiểm! Cần xử lý ngay` };
    } else {
      return { status: 'good', message: `Mực nước ${level.toFixed(1)} cm - Ở mức chấp nhận được` };
    }
  }

  assessWaterQuality(quality: number): { status: string; message: string } {
    // TDS/PPM assessment
    if (quality >= 0 && quality <= 50) {
      return { status: 'excellent', message: `Chất lượng ${quality.toFixed(1)} ppm - Rất tốt, nước sạch` };
    } else if (quality > 50 && quality <= 150) {
      return { status: 'good', message: `Chất lượng ${quality.toFixed(1)} ppm - Tốt, phù hợp cho cá` };
    } else if (quality > 150 && quality <= 300) {
      return { status: 'warning', message: `Chất lượng ${quality.toFixed(1)} ppm - Cần thay nước sớm` };
    } else {
      return { status: 'critical', message: `Chất lượng ${quality.toFixed(1)} ppm - Nguy hiểm! Cần thay nước ngay` };
    }
  }

  getStatusColor(status: string): string {
    switch (status) {
      case 'excellent': return 'text-green-600 bg-green-50 border-green-500';
      case 'good': return 'text-blue-600 bg-blue-50 border-blue-500';
      case 'warning': return 'text-yellow-600 bg-yellow-50 border-yellow-500';
      case 'critical': return 'text-red-600 bg-red-50 border-red-500';
      default: return 'text-gray-600 bg-gray-50 border-gray-500';
    }
  }

  getStatusIcon(status: string): string {
    switch (status) {
      case 'excellent': return 'pi-check-circle';
      case 'good': return 'pi-info-circle';
      case 'warning': return 'pi-exclamation-triangle';
      case 'critical': return 'pi-times-circle';
      default: return 'pi-question-circle';
    }
  }

  // System Control Methods
  updateOxygenStatus(): void {
    this.fishTankService.getOxygenStatus().subscribe({
      next: (response) => {
        this.oxygenStatus = {
          isOn: response.isOn,
          updatedAt: response.updatedAt
        };
        this.oxygenDisplayState = response.isOn;
      },
      error: (error) => {
        console.error('Error fetching oxygen status:', error);
      }
    });
  }

  toggleOxygen(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    
    if (!this.oxygenStatus) return;
    // Get the current status (before toggle)
    const currentStatus = this.oxygenDisplayState;
    // The new status will be the opposite
    const newStatus = !currentStatus;
    const action = newStatus ? 'bật' : 'tắt';
    
    this.confirmationService.confirm({
      message: `Bạn có chắc chắn muốn ${action} hệ thống sục oxy không?`,
      header: 'Xác nhận',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Xác nhận',
      rejectLabel: 'Hủy',
      accept: () => {
        // Update display state immediately
        this.oxygenDisplayState = newStatus;
        this.fishTankService.toggleOxygenSystem(newStatus).subscribe({
          next: (response) => {
            this.oxygenStatus = {
              isOn: response.isOn,
              updatedAt: response.updatedAt
            };
            this.oxygenDisplayState = response.isOn;
            this.messageService.add({
              severity: 'success',
              summary: 'Thành công',
              detail: `Đã ${action} hệ thống sục oxy`
            });
          },
          error: (error) => {
            console.error('Error toggling oxygen system:', error);
            // Revert display state on error
            this.oxygenDisplayState = currentStatus;
            this.messageService.add({
              severity: 'error',
              summary: 'Lỗi',
              detail: 'Không thể thay đổi trạng thái hệ thống sục oxy'
            });
          }
        });
      },
      reject: () => {
        // Do nothing - keep current status (display state already unchanged)
      }
    });
  }

  updateWaterDrainageStatus(): void {
    this.fishTankService.getWaterDrainageStatus().subscribe({
      next: (response) => {
        this.waterDrainageStatus = {
          isOn: response.isOn,
          updatedAt: response.updatedAt
        };
        this.waterDrainageDisplayState = response.isOn;
      },
      error: (error) => {
        console.error('Error fetching water drainage status:', error);
      }
    });
  }

  toggleWaterDrainage(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    
    if (!this.waterDrainageStatus) return;
    // Get the current status (before toggle)
    const currentStatus = this.waterDrainageDisplayState;
    // The new status will be the opposite
    const newStatus = !currentStatus;
    const action = newStatus ? 'bật' : 'tắt';
    
    this.confirmationService.confirm({
      message: `Bạn có chắc chắn muốn ${action} hệ thống thay nước không?`,
      header: 'Xác nhận',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Xác nhận',
      rejectLabel: 'Hủy',
      accept: () => {
        // Update display state immediately
        this.waterDrainageDisplayState = newStatus;
        this.fishTankService.toggleWaterDrainage(newStatus).subscribe({
          next: (response) => {
            this.waterDrainageStatus = {
              isOn: response.isOn,
              updatedAt: response.updatedAt
            };
            this.waterDrainageDisplayState = response.isOn;
            this.messageService.add({
              severity: 'success',
              summary: 'Thành công',
              detail: `Đã ${action} hệ thống thay nước`
            });
          },
          error: (error) => {
            console.error('Error toggling water drainage:', error);
            // Revert display state on error
            this.waterDrainageDisplayState = currentStatus;
            this.messageService.add({
              severity: 'error',
              summary: 'Lỗi',
              detail: 'Không thể thay đổi trạng thái hệ thống thay nước'
            });
          }
        });
      },
      reject: () => {
        // Do nothing - keep current status (display state already unchanged)
      }
    });
  }

  updateFeedingSchedule(): void {
    this.fishTankService.getFeedingSchedule().subscribe({
      next: (response) => {
        this.feedingSchedule = {
          isEnabled: response.isEnabled,
          scheduleType: response.scheduleType,
          intervalValue: response.intervalValue,
          scheduledDateTime: response.scheduledDateTime,
          lastFedAt: response.lastFedAt || response.lastFeedingTime,
          nextFeedingTime: response.nextFeedingTime
        };
        // Update display state from response
        this.feedingDisplayState = response.isEnabled;
        // Update local form values
        if (response.scheduleType) {
          this.feedingScheduleType = response.scheduleType as 'INTERVAL' | 'SPECIFIC_TIME';
        }
        // Only update feedingIntervalValue from API if user is not currently selecting a value
        // This prevents race condition where API response resets the value user just selected
        if (!this.selectedIntervalValue) {
          if (response.intervalValue) {
            // Always set the interval value from API to keep the selected value
            this.feedingIntervalValue = response.intervalValue;
            // If the value from API is not in our options, add it to options
            const exists = this.intervalOptions.some(opt => opt.value === response.intervalValue);
            if (!exists && response.intervalValue) {
              // Parse the interval value to create a label
              const parts = response.intervalValue.split(':');
              if (parts.length === 3) {
                const hours = parseInt(parts[0]);
                const minutes = parseInt(parts[1]);
                const seconds = parseInt(parts[2]);
                let label = '';
                if (hours > 0) {
                  label = `${hours} giờ`;
                } else if (minutes > 0) {
                  label = `${minutes} phút`;
                } else {
                  label = `${seconds} giây`;
                }
                this.intervalOptions.push({ label: label, value: response.intervalValue });
              }
            }
          } else {
            // If API returns null, set to null so user can select a value
            this.feedingIntervalValue = null;
          }
        }
        if (response.scheduledDateTime) {
          // Parse ISO format: 2025-11-29T21:29:35 or dd/MM/yyyy HH:mm:ss
          try {
            // Try ISO format first
            const isoDate = new Date(response.scheduledDateTime);
            if (!isNaN(isoDate.getTime())) {
              this.feedingScheduledTime = isoDate;
            } else {
              // Fallback to old format: dd/MM/yyyy HH:mm:ss
              const parts = response.scheduledDateTime.split(' ');
              if (parts.length === 2) {
                const dateParts = parts[0].split('/');
                const timeParts = parts[1].split(':');
                this.feedingScheduledTime = new Date(
                  parseInt(dateParts[2]),
                  parseInt(dateParts[1]) - 1,
                  parseInt(dateParts[0]),
                  parseInt(timeParts[0]),
                  parseInt(timeParts[1]),
                  parseInt(timeParts[2])
                );
              }
            }
          } catch (error) {
            console.error('Error parsing scheduledDateTime:', error);
          }
        }
        // Update countdown when schedule is fetched
        // This ensures countdown starts immediately when scheduledDateTime is available
        this.updateCountdown();
      },
      error: (error) => {
        console.error('Error fetching feeding schedule:', error);
      }
    });
  }


  toggleFeeding(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    
    if (!this.feedingSchedule) return;
    
    this.confirmationService.confirm({
      message: `Bạn có chắc chắn muốn cho cá ăn ngay bây giờ không?`,
      header: 'Xác nhận',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Xác nhận',
      rejectLabel: 'Hủy',
      accept: () => {
        this.fishTankService.triggerFeeding().subscribe({
          next: (response) => {
            this.feedingSchedule = {
              isEnabled: response.isEnabled,
              scheduleType: response.scheduleType,
              intervalValue: response.intervalValue,
              scheduledDateTime: response.scheduledDateTime,
              lastFedAt: response.lastFedAt || response.lastFeedingTime,
              nextFeedingTime: response.nextFeedingTime
            };
            this.feedingDisplayState = response.isEnabled;
            this.updateCountdown();
            this.messageService.add({
              severity: 'success',
              summary: 'Thành công',
              detail: 'Đã kích hoạt cho cá ăn'
            });
            // Refresh schedule after a short delay to get updated data
            setTimeout(() => {
              this.updateFeedingSchedule();
            }, 1000);
          },
          error: (error) => {
            console.error('Error triggering feeding:', error);
            this.messageService.add({
              severity: 'error',
              summary: 'Lỗi',
              detail: 'Không thể kích hoạt cho cá ăn'
            });
          }
        });
      },
      reject: () => {
        // Do nothing
      }
    });
  }


  updateFeedingScheduleConfig(intervalValue?: string | null): void {
    // Use provided value or fallback to current value
    const valueToUse = intervalValue !== undefined ? intervalValue : this.feedingIntervalValue;
    
    if (!this.feedingSchedule || !valueToUse) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Cảnh báo',
        detail: 'Vui lòng chọn khoảng thời gian'
      });
      return;
    }

    const request = {
      isEnabled: this.feedingSchedule.isEnabled,
      scheduleType: 'INTERVAL' as 'INTERVAL' | 'SPECIFIC_TIME',
      intervalValue: valueToUse
    };

        this.fishTankService.updateFeedingSchedule(request).subscribe({
          next: (response) => {
            this.feedingSchedule = {
              isEnabled: response.isEnabled,
              scheduleType: response.scheduleType,
              intervalValue: response.intervalValue,
              scheduledDateTime: response.scheduledDateTime,
              lastFedAt: response.lastFedAt || response.lastFeedingTime,
              nextFeedingTime: response.nextFeedingTime
            };
            this.feedingDisplayState = response.isEnabled;
            this.updateCountdown();
            this.messageService.add({
              severity: 'success',
              summary: 'Thành công',
              detail: 'Đã cập nhật lịch cho cá ăn'
            });
          },
      error: (error) => {
        console.error('Error updating feeding schedule:', error);
        this.messageService.add({
          severity: 'error',
          summary: 'Lỗi',
          detail: 'Không thể cập nhật lịch cho cá ăn'
        });
      }
    });
  }

  onIntervalSelected(): void {
    if (!this.feedingIntervalValue) return;
    
    // Save the selected value immediately to prevent race condition with updateFeedingSchedule()
    this.selectedIntervalValue = this.feedingIntervalValue;
    
    const selectedOption = this.intervalOptions.find(opt => opt.value === this.feedingIntervalValue);
    const label = selectedOption ? selectedOption.label : this.feedingIntervalValue;
    
    this.confirmationService.confirm({
      message: `Bạn có chắc chắn muốn đặt khoảng thời gian cho cá ăn là: ${label} (${this.feedingIntervalValue})?`,
      header: 'Xác nhận',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Xác nhận',
      rejectLabel: 'Hủy',
      accept: () => {
        // Use the saved value instead of this.feedingIntervalValue which might be reset
        this.updateFeedingScheduleConfig(this.selectedIntervalValue);
        this.selectedIntervalValue = null; // Clear after use
      },
      reject: () => {
        // Revert to previous value if cancelled
        if (this.feedingSchedule?.intervalValue) {
          this.feedingIntervalValue = this.feedingSchedule.intervalValue;
        } else {
          this.feedingIntervalValue = null;
        }
        this.selectedIntervalValue = null; // Clear on cancel
      }
    });
  }

  startCountdown(): void {
    // Update countdown immediately
    this.updateCountdown();
    // Update countdown every second
    if (this.countdownSubscription) {
      this.countdownSubscription.unsubscribe();
    }
    this.countdownSubscription = interval(1000).subscribe(() => {
      this.updateCountdown();
    });
  }

  updateCountdown(): void {
    if (!this.feedingSchedule) {
      this.countdownTime = '00:00:00';
      this.countdownSeconds = 0;
      this.countdownStatus = 'no_schedule';
      return;
    }

    // Check if scheduledDateTime exists - this is the key condition for countdown
    if (!this.feedingSchedule.scheduledDateTime) {
      this.countdownTime = '00:00:00';
      this.countdownSeconds = 0;
      this.countdownStatus = 'no_schedule';
      return;
    }

    try {
      // Parse scheduledDateTime from ISO format: 2025-11-29T15:40:46
      // API returns UTC time, we need to add 7 hours to convert to UTC+7 (Vietnam timezone)
      const scheduledDateUTC = new Date(this.feedingSchedule.scheduledDateTime);

      // Check if date is valid
      if (isNaN(scheduledDateUTC.getTime())) {
        this.countdownTime = '00:00:00';
        this.countdownSeconds = 0;
        this.countdownStatus = 'no_schedule';
        return;
      }

      // Add 7 hours (UTC+7) to convert to Vietnam timezone
      const scheduledDate = new Date(scheduledDateUTC.getTime() + (7 * 60 * 60 * 1000));

      // Get current time (local time, already in UTC+7)
      const now = new Date();
      
      // Calculate difference in milliseconds
      // scheduledDate is now in UTC+7, now is also in UTC+7 (local time)
      const diff = scheduledDate.getTime() - now.getTime();

      // If time has passed (diff <= 0)
      if (diff <= 0) {
        this.countdownTime = '00:00:00';
        this.countdownSeconds = 0;
        // Show "passed" status regardless of isEnabled
        this.countdownStatus = 'passed';
        return;
      }

      // Countdown is active (time hasn't passed yet)
      // Start counting down when scheduledDateTime exists
      this.countdownStatus = 'counting';
      this.countdownSeconds = Math.floor(diff / 1000);
      const hours = Math.floor(this.countdownSeconds / 3600);
      const minutes = Math.floor((this.countdownSeconds % 3600) / 60);
      const seconds = this.countdownSeconds % 60;

      this.countdownTime = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    } catch (error) {
      console.error('Error parsing scheduledDateTime:', error);
      this.countdownTime = '00:00:00';
      this.countdownSeconds = 0;
      this.countdownStatus = 'no_schedule';
    }
  }

  getIntervalLabel(): string {
    if (!this.feedingIntervalValue) {
      return '';
    }
    const option = this.intervalOptions.find(opt => opt.value === this.feedingIntervalValue);
    return option ? option.label : this.feedingIntervalValue;
  }

  formatLastFedAt(): string {
    if (!this.feedingSchedule?.lastFedAt) {
      return '';
    }
    return this.formatDate(this.feedingSchedule.lastFedAt);
  }

  formatScheduledDateTime(): string {
    if (!this.feedingSchedule?.scheduledDateTime) {
      return '';
    }
    try {
      const date = new Date(this.feedingSchedule.scheduledDateTime);
      if (isNaN(date.getTime())) {
        return this.feedingSchedule.scheduledDateTime;
      }
      return this.formatDateTime(date);
    } catch (error) {
      return this.feedingSchedule.scheduledDateTime;
    }
  }

  formatDateTimeForAPI(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  }

  formatDateTime(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  }

  loadCharts(): void {
    // Always use current input values - they persist after search
    // The lastSearchParams is only used as backup if all inputs are cleared
    // This ensures that after user searches, the params remain in the inputs
    // and subsequent automatic refreshes will use those same params
    const startDateParam = this.startDate ? this.formatDateForAPI(this.startDate) : undefined;
    const endDateParam = this.endDate ? this.formatDateForAPI(this.endDate) : undefined;
    
    // Use hoursAgo only if startDate and endDate are not set
    // If both dates are not set, use hoursAgo (default to 24 hours)
    // If either date is set, don't use hoursAgo
    let hoursAgoParam: number | undefined;
    if (!startDateParam && !endDateParam) {
      // No date range specified, use hoursAgo (default to 24 hours)
      hoursAgoParam = (this.hoursAgo && this.hoursAgo >= 1) ? this.hoursAgo : 24;
    } else {
      // Date range is specified, don't use hoursAgo
      hoursAgoParam = undefined;
    }
    
    // Load all data in parallel
    forkJoin({
      temperature: this.fishTankService.getTemperatureChart(startDateParam, endDateParam, hoursAgoParam),
      waterLevel: this.fishTankService.getWaterLevelChart(startDateParam, endDateParam, hoursAgoParam),
      waterQuality: this.fishTankService.getWaterQualityChart(startDateParam, endDateParam, hoursAgoParam)
    }).subscribe({
      next: (results) => {
        this.temperatureData = results.temperature;
        this.waterLevelData = results.waterLevel;
        this.waterQualityData = results.waterQuality;

        // Update current values
        if (results.temperature && results.temperature.length > 0) {
          this.currentTemperature = results.temperature[results.temperature.length - 1].value;
        }
        if (results.waterLevel && results.waterLevel.length > 0) {
          this.currentWaterLevel = results.waterLevel[results.waterLevel.length - 1].value;
        }
        if (results.waterQuality && results.waterQuality.length > 0) {
          this.currentWaterQuality = results.waterQuality[results.waterQuality.length - 1].value;
        }
        
        // Assess overall status after loading data
        this.assessOverallStatus();

        // Create charts
        this.createTemperatureChart(results.temperature);
        this.createWaterLevelChart(results.waterLevel);
        this.createWaterQualityChart(results.waterQuality);
        this.createCombinedChart(results.temperature, results.waterLevel, results.waterQuality);
      },
      error: (error) => {
        console.error('Error loading charts:', error);
      }
    });
  }

  createChart(
    ctx: CanvasRenderingContext2D,
    data: ChartDataPoint[],
    chartType: ChartTypeOption,
    label: string,
    color: string,
    backgroundColor: string
  ): Chart {
    const labels = data.map(d => this.formatDate(d.timestamp));
    const values = data.map(d => d.value);

    let config: ChartConfiguration;

    if (chartType === 'doughnut' || chartType === 'pie') {
      // For pie/doughnut charts, use only the last few data points
      const recentData = data.slice(-10);
      const recentLabels = recentData.map(d => this.formatDate(d.timestamp));
      const recentValues = recentData.map(d => d.value);

      config = {
        type: chartType as ChartType,
        data: {
          labels: recentLabels,
          datasets: [{
            label: label,
            data: recentValues,
            backgroundColor: this.generateColors(recentValues.length, backgroundColor),
            borderColor: color,
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              position: 'right'
            },
            tooltip: {
              mode: 'index',
              intersect: false
            }
          }
        }
      };
    } else {
      config = {
        type: chartType as ChartType,
        data: {
          labels: labels,
          datasets: [{
            label: label,
            data: values,
            borderColor: color,
            backgroundColor: backgroundColor,
            tension: chartType === 'line' ? 0.4 : 0,
            fill: chartType === 'line',
            pointRadius: chartType === 'line' ? 2 : 0,
            pointHoverRadius: chartType === 'line' ? 5 : 0,
            borderRadius: chartType === 'bar' ? 4 : 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              position: 'top'
            },
            tooltip: {
              mode: 'index',
              intersect: false
            }
          },
          scales: (chartType === 'line' || chartType === 'bar') ? {
            y: {
              beginAtZero: false,
              title: {
                display: true,
                text: label
              }
            },
            x: {
              title: {
                display: true,
                text: 'Thời gian'
              }
            }
          } : undefined
        }
      };
    }

    return new Chart(ctx, config);
  }

  createTemperatureChart(data: ChartDataPoint[]): void {
    if (this.temperatureChart) {
      this.temperatureChart.destroy();
    }

    const ctx = this.temperatureChartRef?.nativeElement?.getContext('2d');
    if (!ctx || !data || data.length === 0) return;

    this.temperatureChart = this.createChart(
      ctx,
      data,
      this.temperatureChartType,
      'Nhiệt độ (°C)',
      'rgb(239, 68, 68)',
      'rgba(239, 68, 68, 0.1)'
    );
  }

  createWaterLevelChart(data: ChartDataPoint[]): void {
    if (this.waterLevelChart) {
      this.waterLevelChart.destroy();
    }

    const ctx = this.waterLevelChartRef?.nativeElement?.getContext('2d');
    if (!ctx || !data || data.length === 0) return;

    this.waterLevelChart = this.createChart(
      ctx,
      data,
      this.waterLevelChartType,
      'Độ cao nước (cm)',
      'rgb(59, 130, 246)',
      'rgba(59, 130, 246, 0.1)'
    );
  }

  createWaterQualityChart(data: ChartDataPoint[]): void {
    if (this.waterQualityChart) {
      this.waterQualityChart.destroy();
    }

    const ctx = this.waterQualityChartRef?.nativeElement?.getContext('2d');
    if (!ctx || !data || data.length === 0) return;

    this.waterQualityChart = this.createChart(
      ctx,
      data,
      this.waterQualityChartType,
      'Chất lượng nước',
      'rgb(34, 197, 94)',
      'rgba(34, 197, 94, 0.1)'
    );
  }

  createCombinedChart(
    temperatureData: ChartDataPoint[],
    waterLevelData: ChartDataPoint[],
    waterQualityData: ChartDataPoint[]
  ): void {
    if (this.combinedChart) {
      this.combinedChart.destroy();
    }

    const ctx = this.combinedChartRef?.nativeElement?.getContext('2d');
    if (!ctx) return;

    const labels = temperatureData.map(d => this.formatDate(d.timestamp));
    const tempValues = temperatureData.map(d => d.value);
    const levelValues = waterLevelData.map(d => d.value);
    const qualityValues = waterQualityData.map(d => d.value);

    let config: ChartConfiguration;

    if (this.combinedChartType === 'doughnut' || this.combinedChartType === 'pie') {
      // For pie/doughnut, show average values
      const avgTemp = tempValues.reduce((a, b) => a + b, 0) / tempValues.length;
      const avgLevel = levelValues.reduce((a, b) => a + b, 0) / levelValues.length;
      const avgQuality = qualityValues.reduce((a, b) => a + b, 0) / qualityValues.length;

      config = {
        type: this.combinedChartType as ChartType,
        data: {
          labels: ['Nhiệt độ (°C)', 'Mực nước (cm)', 'Chất lượng nước'],
          datasets: [{
            label: 'Giá trị trung bình',
            data: [avgTemp, avgLevel, avgQuality],
            backgroundColor: [
              'rgba(239, 68, 68, 0.8)',
              'rgba(59, 130, 246, 0.8)',
              'rgba(34, 197, 94, 0.8)'
            ],
            borderColor: [
              'rgb(239, 68, 68)',
              'rgb(59, 130, 246)',
              'rgb(34, 197, 94)'
            ],
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              position: 'right'
            },
            tooltip: {
              callbacks: {
                label: function(context) {
                  const label = context.label || '';
                  const value = context.parsed || 0;
                  return `${label}: ${value.toFixed(2)}`;
                }
              }
            }
          }
        }
      };
    } else {
      config = {
        type: this.combinedChartType as ChartType,
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Nhiệt độ (°C)',
              data: tempValues,
              borderColor: 'rgb(239, 68, 68)',
              backgroundColor: 'rgba(239, 68, 68, 0.15)',
              tension: this.combinedChartType === 'line' ? 0.5 : 0,
              fill: this.combinedChartType === 'line' ? true : false,
              yAxisID: this.combinedChartType === 'line' ? 'y' : undefined,
              pointRadius: 0,
              pointHoverRadius: this.combinedChartType === 'line' ? 6 : 0,
              pointBackgroundColor: 'rgb(239, 68, 68)',
              pointBorderColor: '#ffffff',
              pointBorderWidth: 2,
              borderWidth: 2,
              borderRadius: this.combinedChartType === 'bar' ? 4 : 0,
              spanGaps: true,
              segment: {
                borderDash: (ctx) => []
              }
            },
            {
              label: 'Mực nước (cm)',
              data: levelValues,
              borderColor: 'rgb(59, 130, 246)',
              backgroundColor: 'rgba(59, 130, 246, 0.15)',
              tension: this.combinedChartType === 'line' ? 0.5 : 0,
              fill: this.combinedChartType === 'line' ? true : false,
              yAxisID: this.combinedChartType === 'line' ? 'y1' : undefined,
              pointRadius: 0,
              pointHoverRadius: this.combinedChartType === 'line' ? 6 : 0,
              pointBackgroundColor: 'rgb(59, 130, 246)',
              pointBorderColor: '#ffffff',
              pointBorderWidth: 2,
              borderWidth: 2,
              borderRadius: this.combinedChartType === 'bar' ? 4 : 0,
              spanGaps: true,
              segment: {
                borderDash: (ctx) => []
              }
            },
            {
              label: 'Chất lượng nước',
              data: qualityValues,
              borderColor: 'rgb(34, 197, 94)',
              backgroundColor: 'rgba(34, 197, 94, 0.15)',
              tension: this.combinedChartType === 'line' ? 0.5 : 0,
              fill: this.combinedChartType === 'line' ? false : false,
              yAxisID: this.combinedChartType === 'line' ? 'y2' : undefined,
              pointRadius: 0,
              pointHoverRadius: this.combinedChartType === 'line' ? 6 : 0,
              pointBackgroundColor: 'rgb(34, 197, 94)',
              pointBorderColor: '#ffffff',
              pointBorderWidth: 2,
              borderWidth: 2,
              borderRadius: this.combinedChartType === 'bar' ? 4 : 0,
              spanGaps: true,
              segment: {
                borderDash: (ctx) => []
              }
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false
          },
          plugins: {
            legend: {
              display: true,
              position: 'top'
            },
            tooltip: {
              mode: 'index',
              intersect: false
            }
          },
          scales: this.combinedChartType === 'line' ? {
            x: {
              title: {
                display: true,
                text: 'Thời gian'
              },
              grid: {
                color: 'rgba(0, 0, 0, 0.05)'
              }
            },
            y: {
              type: 'linear',
              display: true,
              position: 'left',
              title: {
                display: true,
                text: 'Nhiệt độ (°C)',
                color: 'rgb(239, 68, 68)',
                font: {
                  weight: 'bold'
                }
              },
              grid: {
                color: 'rgba(239, 68, 68, 0.1)'
              },
              ticks: {
                color: 'rgb(239, 68, 68)'
              }
            },
            y1: {
              type: 'linear',
              display: true,
              position: 'right',
              title: {
                display: true,
                text: 'Mực nước (cm)',
                color: 'rgb(59, 130, 246)',
                font: {
                  weight: 'bold'
                }
              },
              grid: {
                color: 'rgba(59, 130, 246, 0.1)'
              },
              ticks: {
                color: 'rgb(59, 130, 246)'
              }
            },
            y2: {
              type: 'linear',
              display: true,
              position: 'right',
              title: {
                display: true,
                text: 'Chất lượng nước',
                color: 'rgb(34, 197, 94)',
                font: {
                  weight: 'bold'
                }
              },
              grid: {
                color: 'rgba(34, 197, 94, 0.1)'
              },
              ticks: {
                color: 'rgb(34, 197, 94)'
              }
            }
          } : {
            x: {
              title: {
                display: true,
                text: 'Thời gian'
              }
            },
            y: {
              beginAtZero: false,
              title: {
                display: true,
                text: 'Giá trị'
              }
            }
          }
        }
      };
    }

    this.combinedChart = new Chart(ctx, config);
  }

  generateColors(count: number, baseColor: string): string[] {
    const colors: string[] = [];
    const baseRgb = this.hexToRgb(baseColor) || { r: 239, g: 68, b: 68 };
    
    for (let i = 0; i < count; i++) {
      const alpha = 0.3 + (i / count) * 0.7;
      colors.push(`rgba(${baseRgb.r}, ${baseRgb.g}, ${baseRgb.b}, ${alpha})`);
    }
    return colors;
  }

  hexToRgb(hex: string): { r: number; g: number; b: number } | null {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : null;
  }

  formatDate(timestamp: string): string {
    const date = new Date(timestamp);
    // Add 7 hours for UTC+7 (Vietnam timezone)
    date.setHours(date.getHours() + 7);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  }

  formatDateForAPI(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${year}-${month}-${day}`;
  }

  onSearch(): void {
    // Ensure hoursAgo has a valid value (default to 24 if null or invalid)
    if (!this.hoursAgo || this.hoursAgo < 1) {
      this.hoursAgo = 24;
    }
    
    // Save current search params to backup
    // The params remain in the input fields, so they will persist for subsequent requests
    this.lastSearchParams = {
      startDate: this.startDate,
      endDate: this.endDate,
      hoursAgo: this.hoursAgo
    };
    // Save to localStorage so it persists across page reloads
    this.saveFilterParamsToLocalStorage();
    this.loadCharts();
  }

  onClear(): void {
    // Clear both current and saved params
    this.startDate = null;
    this.endDate = null;
    this.hoursAgo = 24; // Reset to default 24 hours
    this.lastSearchParams = {
      startDate: null,
      endDate: null,
      hoursAgo: 24
    };
    // Save default to localStorage
    this.saveFilterParamsToLocalStorage();
    this.loadCharts();
  }

  onChartTypeChange(chart: 'temperature' | 'waterLevel' | 'waterQuality' | 'combined'): void {
    if (chart === 'temperature' && this.temperatureData.length > 0) {
      this.createTemperatureChart(this.temperatureData);
    } else if (chart === 'waterLevel' && this.waterLevelData.length > 0) {
      this.createWaterLevelChart(this.waterLevelData);
    } else if (chart === 'waterQuality' && this.waterQualityData.length > 0) {
      this.createWaterQualityChart(this.waterQualityData);
    } else if (chart === 'combined' && this.temperatureData.length > 0) {
      this.createCombinedChart(this.temperatureData, this.waterLevelData, this.waterQualityData);
    }
  }

  // LocalStorage methods for filter params
  private saveFilterParamsToLocalStorage(): void {
    const params = {
      startDate: this.startDate ? this.startDate.toISOString() : null,
      endDate: this.endDate ? this.endDate.toISOString() : null,
      hoursAgo: this.hoursAgo
    };
    localStorage.setItem('fishTankFilterParams', JSON.stringify(params));
  }

  private loadFilterParamsFromLocalStorage(): void {
    try {
      const saved = localStorage.getItem('fishTankFilterParams');
      if (saved) {
        const params = JSON.parse(saved);
        if (params.startDate) {
          this.startDate = new Date(params.startDate);
        }
        if (params.endDate) {
          this.endDate = new Date(params.endDate);
        }
        // If hoursAgo is saved and valid, use it; otherwise default to 24
        if (params.hoursAgo != null && params.hoursAgo >= 1) {
          this.hoursAgo = params.hoursAgo;
        } else {
          this.hoursAgo = 24;
        }
      } else {
        // No saved params, set default to 24 hours
        this.hoursAgo = 24;
        this.saveFilterParamsToLocalStorage(); // Save default to localStorage
      }
    } catch (error) {
      console.error('Error loading filter params from localStorage:', error);
      // On error, set default to 24 hours
      this.hoursAgo = 24;
    }
  }
}
