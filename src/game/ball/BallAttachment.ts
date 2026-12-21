import * as THREE from 'three';

const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _worldScale = new THREE.Vector3();

/**
 * Manages exact hierarchical hand-socket attachment & world-space release
 * between the water polo ball and the athlete's right hand bone/socket.
 */
export class BallAttachment {
  private readonly defaultHandSocket: THREE.Object3D;
  private activeSocket: THREE.Object3D;
  private readonly worldParent: THREE.Object3D;
  private readonly ballObject: THREE.Object3D;
  private readonly ballRadius: number;
  private attached = false;

  constructor(
    handSocket: THREE.Object3D,
    worldParent: THREE.Object3D,
    ballObject: THREE.Object3D,
    ballRadius: number,
  ) {
    this.defaultHandSocket = handSocket;
    this.activeSocket = handSocket;
    this.worldParent = worldParent;
    this.ballObject = ballObject;
    this.ballRadius = ballRadius;
  }

  public isAttached(): boolean {
    return this.attached;
  }

  /**
   * Snaps the ball cleanly inside the default (human) athlete's palm socket.
   */
  public attach(): void {
    this.attachTo(this.defaultHandSocket);
  }

  /**
   * Snaps the ball cleanly inside any athlete's right hand palm socket so it follows
   * every shoulder, elbow, torso, turn, and throw animation with zero drift.
   */
  public attachTo(socket: THREE.Object3D): void {
    if (this.attached && this.activeSocket === socket) return;
    this.attached = true;
    this.activeSocket = socket;
    socket.add(this.ballObject);
    this.ballObject.position.set(0, -0.025, this.ballRadius * 0.78);
    this.ballObject.rotation.set(0, 0, 0);
  }

  /**
   * Detaches the ball at the exact world position and rotation of the socket
   * during the shooting/passing release frame so there is zero visual pop.
   */
  public detachToWorld(outWorldPosition?: THREE.Vector3): THREE.Vector3 {
    this.ballObject.updateWorldMatrix(true, false);
    this.ballObject.matrixWorld.decompose(_worldPos, _worldQuat, _worldScale);

    if (this.attached) {
      this.attached = false;
      this.worldParent.add(this.ballObject);
    }

    this.ballObject.position.copy(_worldPos);
    this.ballObject.quaternion.copy(_worldQuat);
    this.ballObject.scale.set(1, 1, 1);

    if (outWorldPosition) {
      outWorldPosition.copy(_worldPos);
      return outWorldPosition;
    }
    return _worldPos.clone();
  }

  public getHandWorldPosition(target = _worldPos): THREE.Vector3 {
    this.activeSocket.updateWorldMatrix(true, false);
    return target.setFromMatrixPosition(this.activeSocket.matrixWorld);
  }

  public canPickup(playerX: number, playerZ: number, ballX: number, ballZ: number, maxRange = 2.45): boolean {
    if (this.attached) return false;
    return Math.hypot(playerX - ballX, playerZ - ballZ) <= maxRange;
  }
}

