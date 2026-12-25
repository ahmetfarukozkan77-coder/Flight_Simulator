#include <emscripten/emscripten.h>
#include <memory>
#include <string>
#include <vector>
#include "FGFDMExec.h"
#include "initialization/FGInitialCondition.h"
#include "initialization/FGTrim.h"
#include "models/FGInertial.h"
#include "models/FGPropagate.h"
#include "models/FGPropulsion.h"
#include "models/FGGroundReactions.h"
#include "input_output/FGPropertyManager.h"
using namespace JSBSim;
static std::unique_ptr<FGFDMExec> f;
static std::vector<SGPropertyNode_ptr> nodes;
extern "C" {
EMSCRIPTEN_KEEPALIVE int jsb_load(const char* model,double dt){
  try{ f=std::make_unique<FGFDMExec>(); f->SetDebugLevel(0); f->SetRootDir(SGPath("/jsb"));
    f->SetAircraftPath(SGPath("aircraft")); f->SetEnginePath(SGPath("engine")); f->SetSystemsPath(SGPath("systems"));
    f->Setdt(dt); bool ok=f->LoadModel(model); nodes.clear(); return ok?1:0; }catch(const std::exception&e){printf("jsb_load: %s\n",e.what());return -1;}catch(...){return -2;} }
EMSCRIPTEN_KEEPALIVE int jsb_node(const char* p){ nodes.push_back(f->GetPropertyManager()->GetNode(std::string(p),true)); return (int)nodes.size()-1; }
EMSCRIPTEN_KEEPALIVE double jsb_get(int i){ return nodes[i]->getDoubleValue(); }
EMSCRIPTEN_KEEPALIVE void jsb_set(int i,double v){ nodes[i]->setDoubleValue(v); }
EMSCRIPTEN_KEEPALIVE void jsb_terrain(double ft){ f->GetInertial()->SetTerrainElevation(ft); }
EMSCRIPTEN_KEEPALIVE int jsb_ic(){ try{ return f->RunIC()?1:0; }catch(const std::exception&e){printf("jsb_ic: %s\n",e.what());return -1;} }
EMSCRIPTEN_KEEPALIVE void jsb_reset(){ f->ResetToInitialConditions(0); }
EMSCRIPTEN_KEEPALIVE void jsb_engine_running(){ f->GetPropulsion()->InitRunning(-1); }
EMSCRIPTEN_KEEPALIVE int jsb_step(int n){ try{ for(int i=0;i<n;i++) if(!f->Run()) return 0; return 1; }catch(const std::exception&e){printf("jsb_step: %s\n",e.what());return -1;} }
EMSCRIPTEN_KEEPALIVE int jsb_trim(int mode){ try{ f->DoTrim(mode); return 1; }catch(const std::exception&e){printf("trim: %s\n",e.what());return 0;} }
}
