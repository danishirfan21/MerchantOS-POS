import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { OperationsComponent } from './app/operations.component';
bootstrapApplication(OperationsComponent,{providers:[provideHttpClient()]}).catch(()=>{});
